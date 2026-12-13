# Edit Studio pack → Benefic: findings, the new process, milestones M27–M32

**Status: the order was agreed 2026-11-29 ("order's fine, start M27"). M27 ✅ (roadmap §2c-septies), M28 ✅ (§2c-octies), M29 ✅ (§2c-nonies; Faces left for the Vlog job), M25 ✅ (§2c-decies), M30 ✅ (§2c-undecies); M31 next, one at a time, each with the user's go.**

**Source:** Ajené Pinnock's AI Editor Package ("EDIT STUDIO"), bought by the user. It lives at `EDITOR\Ajené Pinnock\EDIT STUDIO\`.
- It holds 70 skills in `AI-Editor-Package\skills\`, 9 bonus skills in `Waitlist-Bonuses\skills\`, and the course text in `Download the AI Editor Package.txt`.
- It was a read-only study: nothing was run or installed, and no env files were opened.
- Detailed notes, with file and line references, are in `docs/planning/edit-studio-study/`:

| File | Covers |
|---|---|
| `A-edit-studio-app.md` | the app |
| `B-review-styles-setup.md` | review, styles gallery, setup, APIs, bonuses |
| `C-reel-styles.md` | the 25 new 9:16 styles and the 10 engine pieces |
| `D-longform-clips-carousels.md` | 16:9, vlog, clips, carousels, NLE handoff, trial reels |

**Licence stance:**
- There is no licence file. It is paid material for personal use.
- Rebuild from the notes. Never copy pack code, sample videos, fonts or the written hook/content libraries into Benefic.
- The HyperFrames skills are Apache-2.0, but the pack's copies are older than the installed ones, so ignore them.

---

## 1. What the pack is, in one paragraph

It is a Mac-first skill pack. About 47 editing "styles" are each a Claude skill with a long SKILL.md plus Python scripts that render through HyperFrames. Two local web apps sit on top:
- **Edit Studio** (:4191) is a guided, stage-by-stage app: style → rough cut → hook → look → visuals → faces → preview → export. Every stage opens already filled in with Claude's choice, and the app itself never edits.
- **Edit Review** (:4190) is a preview-and-notes page for edits asked for in the chat.

A third piece, **editing-styles**, is a gallery: an 8-second looping sample of every style, the line to say, and a "Help me pick" box.

On transcription:
- The pack recommends **ElevenLabs** (about $0.22 per hour).
- Its free option is whisper.cpp "small", which is weaker than Benefic's WhisperX large-v3.
- The Groq key from the course was removed from the pack's own code.
- Images come from Openverse and Wikimedia (free, no key), plus Pinterest only through the user's own browser.

## 2. Verdict: what Benefic takes, what it doesn't

**Benefic is already ahead on:**
- the review player (two-player seamless cut, compare, drawing, versions);
- how Claude waits for the user (MCP long-poll, several jobs at once);
- transcription quality;
- the Resolve export (FCPXML 1.10 + OTIO + stems + LUT);
- colour and finishing;
- audio;
- QA and verification;
- Windows.

None of that is replaced.

**The pack is ahead on four things, and those are the plan:**
1. **Choosing before rendering.** Style, cut tightness, hook, look and visuals are picked on the user's own footage before anything renders. Benefic's gates approve finished renders stage by stage.
2. **Showing, not naming.** Every style and option is a moving sample. Benefic's Effects page already does this for effects, but not yet for whole styles or a job's choices.
3. **Token thrift.** Claude reads a short "brief" of only what the user changed, never the raw choice files. Notes are typed edits tied to stable ids, and a check refuses "done" until the rebuilt render shows the change.
4. **A library of proven formats.** 25 new styles are built from about 10 shared engine pieces. With those pieces, each style is mostly data.

**Skipped, with reasons (details in each study file):**
- **A second review app, the file-queue listener, and the pack's player:** Benefic's are better.
- **Apple Vision, Swift, osascript and VideoToolbox:** Mac only. Benefic uses YuNet, BiRefNet and NVENC instead.
- **whisper.cpp small:** weaker than WhisperX.
- **One-skill-per-style with long prose:** costly to load. Benefic keeps presets and engine commands, and takes the catalog data, not the prose.
- **Filling `@@PLACEHOLDER@@` into 35 skill copies:** Benefic presets read `profile.json` when they run.
- **clone-versus, dual-role and origin-story:** these need shoots the user doesn't do.
- **monoline:** a separate faceless product.
- **Remotion split-reel and the Tella connector:** not needed.
- **Hook vaults and outlier lists:** the creator's paid content.
- **Bing scraping:** the pack itself says it returns unrelated results.

---

## 3. The new Benefic process (what changes for the user)

### 3.1 Two routes, one engine
| | **Studio route** (one video, steer every stage) | **Chat route** (batches, trust the defaults) |
|---|---|---|
| Start | Drop footage in `inbox/<job>` or onto the Studio's **New edit** page | "Edit these 5 in `<style>`" |
| Style | Picked in the **Styles gallery**: looping samples, Claude's recommendation with a reason, Help me pick | Named in the message, or Claude recommends one per video in a table |
| Before render | Guided stages, each pre-filled: rough cut (click words, 4 tightness levels), hook (3–5 options, hear it), look (captions, hook, zoom, music, grade, finish on the user's own frame), visuals (3 options per moment), faces | Nothing to steer: the defaults plus the saved look |
| Preview | 540p proxy build. Review page with "what's in it" lanes, typed edits, note tags | **One video first**, reviewed the same way |
| Approve | **Approve with last notes**: applies them, exports once from the camera originals, verifies | Approve video 1 + **"apply my notes to the rest"**: its notes become batch rules, and the other videos build in parallel with no further review |
| Deliver | MP4 + Resolve / Premiere / CapCut handoff + with/without music + phone copy + **trial versions** | Same |

Pressing **Next** all the way through the Studio gives exactly the edit `benefic edit <job> --go` makes. The Studio only steers. The engine does the work in both routes.

### 3.2 What runs when (so the user never waits on Claude)
1. **Footage is dropped.** Intake, transcription and cut candidates start straight away in the background (the GPU lock queues them).
2. **While those run,** the user browses the Styles gallery. Once the first 60 s of transcript exist, Claude's recommendation appears (`suggest.json`: two styles, why, and the words it heard).
3. **All 8 cut versions** (4 tightness levels × fillers on/off) are worked out at `cut --suggest`, so switching between them in the Studio is instant and needs no Claude turn.
4. **Each stage's choices** go to `projects/<job>/choices.json`.
   - Claude never reads that file. It reads `benefic brief <job>`: about 15 short lines of only what differs from the defaults, with ids.
   - `studio_wait` returns the brief with each event.
5. **The preview build** renders only the layers whose inputs changed (as today). Typed edits patch one element and keep its stable id.
6. **Export happens once,** from the originals, verified as today. Trial versions are cut from the finished export by word ranges, so nothing is rebuilt.

### 3.3 Token rules (written into CLAUDE.md and the skills by M27)
1. **CLAUDE.md is a router of about 4 KB,** down from 23 KB.
   - It keeps identity, the hard rules, the pipeline and where to look.
   - The command table moves to `benefic help <cmd>`, which prints the command's own doc comment (the spec lives where it is read).
   - Each skill's details load only when needed.
2. **Claude reads briefs, reports and contact sheets,** never raw JSON, logs or video.
   - Scripts measure and print only the lines that need action (`FAIL`, `WARN`, `NEEDS A LOOK`).
   - Builds fail at the exact word or element.
3. **Scripts do everything deterministic.** Claude writes small JSON plans and makes the judgement calls: which take, which beat, which words.
4. **Background plus wake-up, never polling.** Long steps run in the background, and the Studio's MCP wait costs nothing while the user works.
5. **Stable ids everywhere.** A note or edit points at an element id, so the fix goes to the right stage and file without searching.
6. **Partial everything.** Re-render only the changed graphic, layer or stretch. Trial versions are cut from the render. The transcript is paid for once.
7. **Subagents only for building and batches.**
   - Each worker gets only its slice: one beat's brief, tokens and region, or 10 B-roll clips per worker.
   - Done means the artifact exists on disk and passed its check.
   - Sonnet builds; the main session plans and judges.
8. **Frame budgets** for watching references: at most 2 fps, at most 100 frames, 512 px, with a denser budget for a named range.
9. **One clip first:** the first video or clip of a batch is reviewed, and its notes become batch rules.
10. **A cost gate on anything paid:** an estimate first, a yes, and never a "retry" that charges twice.
11. **Rules that are learned get rewritten, never stacked.**
    - Per-style rules go in `presets/<style>/STYLE.md`; rules for every style go in a new `presets/RULES.md`.
    - When the same UI change is made twice, the Studio offers "save as my rule".

### 3.4 Optional services (local first, the user's pick)
- **Local is the default** and always works offline. Each cloud service is an **opt-in switch** in `profile.json` `"services"`.
  - A job can override it in `project.json`, and a command flag overrides both.
  - The switches show on the Studio **Settings** page with a status chip (off / on, key found / on, no key) and the privacy line "On: your audio is sent to X". `benefic doctor` prints the same table.
- **Keys come only from environment variables:** `ELEVENLABS_API_KEY`, `ASSEMBLYAI_API_KEY`, `GROQ_API_KEY`, `PEXELS_API_KEY`.
  - Never `.env` files, `env.local` or shell profiles.
  - A key is never printed (only "found" or "not found"), never written to a file, and never asked for in the chat.
  - The user runs `setx` themselves, then restarts Claude Code.
- **Every service falls back automatically,** and the report says why:

| Need | Default | Optional |
|---|---|---|
| Transcription | WhisperX large-v3 | ElevenLabs Scribe (speaker labels, keyterms) / AssemblyAI |
| Reference transcripts | yt-dlp captions → WhisperX `--fast` | Groq Whisper |
| Images | own library → Openverse → Wikimedia | Pexels/Pixabay |
| Mood boards | Openverse | Pinterest via Claude in Chrome (the user's own browser, a few searches, never scraping) |
| Music | your folders only | none |

---

## 4. Milestones (proposed order: M27 → M28 → M29 → M25 → M30 → M31 → M32)

| # | Milestone | Key features | Size | Done when |
|---|---|---|---|---|
| **M27** | **Process + token diet + optional services** | CLAUDE.md as a ~4 KB router, `benefic help <cmd>` from each command's doc comment, skills trimmed to judgement only; `benefic brief <job>` (choices, notes, edits, skipped stages and rules as plain lines, only what differs from the defaults; returned by `studio_wait`); the `profile.json` `"services"` switches + Settings page + doctor table + cost gate + env-only keys; `presets/RULES.md` (global rules); frame-budget helper for references; long-recording gate (≥ 20 min: clips or one long edit) | M | a full `_test-raw` edit runs end to end, and the session's tokens are measured against the last run (target: at least 40 % fewer for the same edit); with ElevenLabs on and no key, Benefic falls back to WhisperX and says why |
| **M28** | **Styles gallery: pick before anything starts** | `preset.json` gains `aspect`, `needs` (matte, headroom, inputs, noMedia), `tags` + `cues`, `blurb`, `say`, `lends` / `mixConflicts`, `settings[] {id,label,type,options,default,hint,to}`, `pace` + `paceNote`; `benefic library` renders an **8 s sample loop per style** over the user's own footage (not the pack's samples); Studio **Styles** page (short / long / captions tabs, hover plays, one clip at a time, badges: recommended / yours / needs matte / chat only / 16:9) + **Help me pick** (tag scoring in the browser, no AI) + **Claude recommends** (`suggest.json` from the first 60 s of transcript: two styles, why, "Heard: …"); **New edit** page (pick a job or drop footage → pick style → starts `benefic edit`); mix two styles via `lends` | M | the user opens New edit, sees every style moving on their own footage, takes Claude's recommendation or Help me pick, and the edit starts in that style; a mixed style (A's captions on B) renders |
| **M29** | **Guided Studio: steer before render** | the Guided page per job: Style → Rough cut → Hook → Look → Visuals → Faces → Build preview → Export, each pre-filled, with Next / "use Claude's picks for the rest" / done stages skipped; **rough cut by clicking words** + 4 tightness levels (keep 0.45 / short 0.25 / tight 0.12 / tightest 0.06 s gaps, tuned to the user's mic) × fillers on/off, precomputed, played instantly by the two-player preview, undo, "back to Claude's cut"; **hook stage** (3–5 written hooks with angle + why, or a stronger later line moved to the front with Hear it; opening animations previewed on a real frame); **look panel** on the user's frame (caption style + position dragged with face-clear snap, hook style/size, zoom, music start on the waveform, grade + finish, SFX mode, mix sliders, "anything else?") + **named saved looks**; **visuals stage** (3 options per moment on the real frame, a mini player around each moment, drop your own file + crop, covering / above / below); faces (blur / pixelate / emoji on YuNet tracks); review page gains **"what's in it" lanes**, **note tags** (Wording, Timing, Colour, Remove, Add, Image, Design, Audio), **typed direct edits** (caption-text, lines, emphasis, move, remove, layout, hook-timing, slot-media, graphic-text, sfx-mute/add, mix) on stable ids with a "done must be true" check; **approve with last notes**; "save as my rule" from repeated changes | L | Next all the way gives the same edit as `benefic edit --go` (byte-compared plans); a word click changes the cut with no render; a typed caption edit is applied and verified in the rebuilt preview without Claude opening gfx.json |
| **M25** (revised) | **Assets + profile + brand kits** | creator profile interview (one question at a time, pickers, colours read from the website, fonts found on disk, shared answers asked once) → `profile.json`; **brand-kit page** (logo on light and dark, swatches with a contrast check, fonts in real words, sample hook / caption / lower third) on the Settings page; **client kits** applied to one job only; **personal B-roll library** (index once with batch subagents, 10 clips each, search by meaning, freshness); **asset hunt ladder** own → Openverse → Wikimedia → (optional) Pexels, `assets.json` ledger with source + tier, watermark look-sheet, 3 options per slot (feeds M29 Visuals); **logo fetch + brand colour** | M–L | a script line finds the user's own clip; a beat gets 3 real image options with sources; a client kit changes one job's look and nothing else |
| **M30** | **Reel engine pieces** (unlock the new styles) | (1) head metrics over the whole cut: lowest chin, highest head top, head width, per-second track → `analysis/head.json`; (2) caption modes v2: one-word, phrase 1–3, tiktok outline 2×(2–5), two-size, bold-stack, keyword-slot, glow-stack, ear-to-ear (16:9), the **DP phrase grouper** for every line break, chin-line anchor, per-word rise/blur, strict coverage (every spoken word exactly once); (3) picture-slot renderer (one picture per phrase above the head / below the chin, crop, muted clips, phrase snap, multi-card layouts); (4) whole-reel matte + a behind layer (BiRefNet once, cached); (5) camera rules in `moves` (punch cycle by clip length, A/B alternation, word steps, chin/eye-anchored, pinned-top headroom push, blurred opener, jump-visibility score); (6) full-screen card kit (flip cards, statement cards, caps stack, type card, logo spotlight ×8); (7) board engine (tier S–F, top-5, two-column, if/then grid, numbered list) + layout tester on the worst frame; (8) audit style gates (every join hidden, landed states held ≥ 0.5 s, no window kind twice, first switch ≤ 1.5 s, text never on the face, word coverage); (9) held pauses (`holds` in the cut plan) + typed chapter card | L (split into 2 builds: 1–5 then 6–9) | each piece passes check-page + seek order in 9:16 and 16:9; caption coverage is exact on `_test-raw`; the board engine renders a 5-item ranking from a transcript |
| **M31** | **New styles** (presets on M30, each with its sample loop) | first wave: logo-spotlight, below-head explainer, overhead explainer, tiktok-style, glow-stack, flip-cards, top-five + ranking (fills the `pack-ranking` table gap) + this-versus-that + rapid-list, line-by-line, cinematic-type, ear-to-ear (16:9), minimal YouTube (loudness-held punch-ins, auto slow zoom, text on black), tips-breakdown (chapter markers + a **seeded look per video that avoids the last two**); second wave if wanted: big-type-stack, word-swap, yap-and-show, pop-out-stack, natural-story, seven-phase, if-then grid, voice-note | L (S–M each) | each style edits `_test-raw` (or a fitting test take) end to end, passes `benefic audit` with its own gates, and its sample plays in the gallery |
| **M32** | **Versions + more handoffs** | **trial versions** `benefic versions <job>` (word ranges in play order cut from the finished export: reorder a list ×N with the first leading on item 3, one per hook, "less waffle" under a length cap, cut the intro; joins sheet; each one reviewable); **batch clip review** (all clips of a recording in one Studio batch; one clip's notes carry to the rest); **Premiere** FCP7 xmeml v4 + **CapCut package** (clean framed MP4 + SRT + transparent graphics .mov + read-me) beside the Resolve folder; `render-segment` splice (re-render one stretch into the last export for long-form notes) | M | 10 trial versions come from one approved export in minutes with clean joins; the xmeml imports into Premiere's format checker; a long-form note re-renders only its stretch |

**Later (each needs its own go):**
- **Screen + Camera job (L).** Lens vs monitor decided from head turn plus screen activity, 15 layouts with a spring move between them. It is the biggest long-form addition, but only worth it if the user starts recording their screen.
- **Vlog job (L).** Clips ordered by filming time; voiceover, timestamp or beat vlogs; face hiding.
- **Carousels and stills from a job (L).** Headless Chrome at 2×, plus a still-scoring formula built on the face-scored takes.
- **Placeholder mock-up** from a script, for planning before a shoot.

### Why this order
- **M27 first:** it makes every later milestone cheaper to build and run, and it is the user's "most token-efficient process" ask.
- **M28 and M29 next:** they are the three things the user named, in their words: "the way he displays his different styles", "pick the style before everything starts" and "previewing of the things".
- **M25 before M30–M31:** the picture-led styles and the Visuals stage need real assets.
- **M30 before M31:** about 10 shared pieces turn each new style into data instead of code.
- **M32 last:** it is cheap and builds on everything before it.

### Questions for the user before M27 starts
1. Is the order right? Or should the cheap wins (trial versions, Premiere/CapCut export) come before M29?
2. Which first-wave styles in M31 matter most to you? (The list is ranked by value against effort; your taste may differ.)
3. Should the ElevenLabs switch exist at all? It costs about $0.22 per hour and only adds speaker labels and keyterms over WhisperX.
