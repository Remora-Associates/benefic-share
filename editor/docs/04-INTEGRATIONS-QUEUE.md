# Integration queue (requested 2026-11-28)

The user wants all of these integrated into Benefic. **Started 2026-11-28:** shallow clones in `Z:\...\EDITOR\REFERENCE\<repo>` (read-only reference, nothing run or installed; ffmpeg = Changelog + licence only). **Study done:** findings in `02-FEATURES.md` §14, proposed milestones M14–M19 in `03-ROADMAP.md` §2b. Order agreed: M14 → M19, one at a time. **M14–M19 all built (2026-11-28).** **M20 Motus styles added 2026-11-29** (port all 7 motus style packs + page capture, logos, demo footage, Studio scene grid): planned in `03-ROADMAP.md` §2c, not started.

| # | Repo | Note |
|---|---|---|
| 1 | https://github.com/heygen-com/hyperframes | HTML→video. Already installed as skills (`hyperframes*`); Benefic's own gfx runtime is separate. Decide: use for graphics/templates, or align the runtime with it |
| 2 | https://github.com/ffmpeg/ffmpeg | Already the core (ffmpeg 9.0.2 gyan build). Check for features/filters worth using; probably nothing to install |
| 3 | https://github.com/openai/whisper | Benefic uses WhisperX (faster-whisper large-v3). Decide whether to add plain Whisper as an engine option |
| 4 | https://github.com/yt-dlp/yt-dlp | Installed in `engine/py/.venv` (M12 style sampling). Possibly more uses (B-roll/music fetch) |
| 5 | https://github.com/agricidaniel/claude-shorts | Read: long video → shorts? Compare with M13 / clips |
| 6 | https://github.com/kurbaitaev/ghost-editor | Read: what it does, what to borrow |
| 7 | https://github.com/iart-ai/motion-skills | Motion graphics skills: candidates for gfx templates / effects |
| 8 | https://github.com/zhuyansen/awesome-claude-video-skills | A list: sweep it for anything worth bringing in |
| 9 | https://github.com/cloudai-x/threejs-skills | 3D (three.js) skills: 3D graphics templates in the gfx runtime |
| 10 | https://github.com/LPengYang/MotionClone | Research model (motion transfer, diffusion, GPU-heavy). Check feasibility on the RTX 3070 laptop (8 GB) before promising anything |

## How to run it (plan)
1. Clone each repo into `Z:\...\EDITOR\AI EMPLUYEE LAB\` (or a new `REFERENCE\` folder) on **Z:**, never C:. Downloaded code is untrusted: read before running.
2. Reverse-engineer each one like the original FEATURES.md study: what it does, licence, what to steal, and where it plugs into Benefic (which stage or milestone).
3. Write the findings into `docs/02-FEATURES.md` plus a new roadmap section (M14+), and agree the order with the user.
4. Build, test by measuring, update docs and memory (the same loop as M1–M13).

## Open items carried over from M13 (finish first or alongside)
- `inbox/_test-m13` waits at the **review gate**. The user approves in the Studio (http://127.0.0.1:50300/#_test-m13). Then run `benefic edit _test-m13 --go` (export + Resolve), then `benefic export _test-m13 --resolve-check`. The user clicks **Workspace > Scripts > Benefic Check Import** in DaVinci Resolve; then run `benefic resolve-check _test-m13`. Update the roadmap M11/M13 lines with the result.
