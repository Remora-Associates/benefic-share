# Benefic

![Benefic](assets/brand/turtle-512.png)

Your own Claude-driven video editor:
1. Drop raw footage, audio, B-roll and music into `inbox/<job>/`.
2. Claude runs every step: transcription → rough cut → audio polish → beat map → graphics & captions → colour → SFX & music → review.
3. You watch, leave notes and approve in the **Studio** (a browser app on your own machine).
4. Export an MP4 plus a **DaVinci Resolve timeline**.

Built for a **Sony camera + external mic in Audacity** setup: the mic is the main audio, the camera mic is used for syncing and as backup. Everything is stored on **Z:**.

**New here? Start with the tutorials:** [`docs/tutorials/`](docs/tutorials/) (also in the Studio: the **Tutorials** page). [Getting started](docs/tutorials/01-getting-started.md) · [Your first video](docs/tutorials/02-first-video.md) · [Reviewing in the Studio](docs/tutorials/03-reviewing-in-the-studio.md) · [Troubleshooting](docs/tutorials/14-troubleshooting.md)

## Status (2026-11-29)

Every milestone of the roadmap is built and tested: ✅ M1 Intake · M2 Transcription · M3 Rough cut · M4 Studio · M5 Audio polish · M6 Beat map & plan · M7 Graphics & captions · M8 Colour grade · M9 SFX & music · M10 Review & revisions · M11 Export (MP4 + DaVinci Resolve) · M12 Presets & style sampling · M13 Orchestrator.

Integrations, all built: ✅ M14 Engine upgrades (`benefic fetch`, `--fast`) · M15 Cut & voice precision · M16 GSAP + HyperFrames blocks · M17 3D graphics · M18 Clip mining + auto-reframe · M19 Matte & transitions · M20 motus styles + engines · M21 Studio rebuild + several videos at once · M22 Footage moves + B-roll · M23 Finishing + legibility · M24 Graphics library · M26 Editorial engine · M27 Process + token diet + optional services (`benefic brief`, `benefic help`, `benefic services`, `benefic frames`, the Studio Settings page) · M28 Styles gallery (the Studio's **New edit** and **Styles** pages: every style as an 8 s sample on your footage, a recommendation, Help me pick, mixing two styles) · M29 Guided Studio (the review page's **Guide** tab: cut by clicking words, pause length, hook options, the look panel + saved looks, visuals; typed edits checked after the render) · M25 Brand + assets (the Studio's **Brand** page: a one-question-at-a-time brand interview, client kits per job, your own searchable B-roll library, real pictures for B-roll moments with their sources) · M30 Reel engine pieces (head lines, 9 caption looks with exact word coverage, picture slots, the speaker cut out over the whole video for things behind the head, camera rules, full-screen cards, ranking/tier boards, style checks in `benefic audit`, held pauses with chapter cards). Next (agreed order): M31 → M32 (`docs/06-EDIT-STUDIO-PLAN.md`).

The Studio also has an **Effects** page (every effect and look, grouped by where it came from, with previews: `benefic library` builds it) and a **Tutorials** page.

**M31 new styles: built, not finished** (corrected 2026-12-11): 11 first-wave styles in `presets/` say "Built (M31)" in
their STYLE.md (cinematic-type, ear-to-ear, flip-cards, glow-stack, line-by-line, logo-spotlight, minimal-youtube,
rapid-list, this-versus-that, tips-breakdown, top-five; the 2026-12-03 bug audit counts 15). None has its 8 s gallery
preview yet, and `engine/test/m31-cards-styles-test.mjs` was failing at the audit (glow-stack blocks not at one level,
26/58; `docs/audits/2026-12-03-bug-audit.md`).
**Not started (needs your go):** M32 versions + handoffs (`docs/06-EDIT-STUDIO-PLAN.md`).

## Quick start
```
benefic doctor                   # check tools
benefic new my-video             # creates inbox\my-video\{raw,audio,broll,music}
# drop the camera files in raw\, the Audacity WAV in audio\, then tell Claude: "edit my-video"
benefic edit my-video --go       # the whole edit, stage by stage (Claude asks once, then runs it; you approve in the Studio)
benefic studio                   # the Studio: Films, Now, Renders, Effects, Tutorials, and the review page
benefic export my-video          # final MP4 from the camera originals (verified) + DaVinci Resolve timeline
benefic deliver my-video         # with / without music masters + a phone copy under 30 MB
```

The stages one by one (what `benefic edit --go` runs for you):
```
benefic intake my-video          # probe, sync the mic, proxies, contact sheets
benefic transcribe my-video      # word-timed transcript from the mic (names to spell: inbox\my-video\vocab.txt)
benefic cut my-video --suggest   # retakes, false starts, blinks; Claude edits plan\cut-plan.json
benefic cut my-video             # renders conform\cut.mp4 and verifies it
benefic audio my-video           # polish the voice to -16 LUFS
benefic add-mic my-video "D:\Audacity\take1.wav"   # got the mic file later? sync it in and switch the cut over
benefic plan my-video --suggest  # what could go on screen; Claude writes the beat map
benefic plan my-video            # validate + storyboard → approve in the Studio's Plan tab
benefic audit my-video           # editorial audit: every graphic has a reason, the intro moves, you stay on screen
benefic gfx my-video             # graphics + captions → cut-gfx.mp4 (benefic moves for punch-ins, B-roll, the hook)
benefic grade my-video           # colour + finishing look; one LUT, live in the Studio = baked in the render
benefic sound my-video           # SFX by meaning + music → -14 LUFS master and stems
benefic qa my-video              # QA of the finished video (flashes, frozen, face covered, lip sync...)
```

Styles and more:
```
benefic preset                   # styles: default, pack-* (Creator Skill Pack), your sampled ones
benefic style my-look --from "<url or file>"   # measure a reference video → draft preset
benefic motus styles             # the 7 motus whole-reel styles (benefic edit my-video --motus ribbon-depth)
benefic clips big-call --suggest # find the best clips in a long recording
benefic batch a b c --go         # several videos at once
benefic library                  # rebuild the Effects page (run after adding a template or style)
```

In Claude Code, approve the `benefic-studio` MCP server (from `.mcp.json`) once; then Claude waits for your Studio notes with `studio_wait` instead of you copy-pasting.

## Documents

| File | What it is |
|---|---|
| [`docs/tutorials/`](docs/tutorials/) | **How to use Benefic**, step by step (18 topics; also the Studio's Tutorials page) |
| [`CLAUDE.md`](CLAUDE.md) | Every command and the project layout (what Claude reads first) |
| [`docs/01-PLANNING-PROCESS.md`](docs/01-PLANNING-PROCESS.md) | Session log: request, findings, decisions. **Add a dated entry each session.** |
| [`docs/02-FEATURES.md`](docs/02-FEATURES.md) | Where every borrowed technique came from, source by source, with licences |
| [`docs/03-ROADMAP.md`](docs/03-ROADMAP.md) | Architecture, the `timeline.json` model, every milestone with its done-when test |
| [`docs/05-GAP-AUDIT.md`](docs/05-GAP-AUDIT.md) | What the sources had that Benefic didn't (and the order it was built in) |
| [`docs/planning/approved-plan-2026-11-26.md`](docs/planning/approved-plan-2026-11-26.md) | The original approved plan |

## Decisions so far
- Both **9:16 and 16:9**
- **Own browser editor** for preview and review
- **DaVinci:** timeline-file export (FCPXML/OTIO) first; Resolve scripting for the one-click import check
- **Windows-first**, everything on **Z:**
- Personal use only: never sold or distributed
