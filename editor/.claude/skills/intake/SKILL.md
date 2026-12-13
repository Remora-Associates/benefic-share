---
name: intake
description: Benefic stage 1. Take a job from inbox/<job>/ into projects/<job>/ (probe every file, warn on VFR/HDR/no-audio/clipping, sync separate recorder audio to camera clips, build editing proxies, filmstrips and timestamped contact sheets), then review the result. Use when the user drops footage into the Benefic inbox and says "go", "intake <job>", "start a new edit", "I've added footage", or "sync my audio".
---

# Intake (M1)

## 1. Find the job
- If the user named a job, use it. Otherwise run `benefic jobs` and ask which one (or, if there is exactly one not yet ingested, use it and say so).
- If the folder doesn't exist: `benefic new <job>`, tell them where to drop files, and stop.

Folder meaning (subfolders and loose files both work):
- `raw/`: camera A-roll (loose video files count as raw)
- `audio/`: separate recorder/lav audio to sync to the camera
- `broll/`: cutaways, images
- `music/`: music beds

## 2. Run it
```
benefic intake <job> --json
```
Options: `--force` (ignore cache), `--no-sync`, `--no-proxies`, `--no-sheets`, `--jobs N`.
Re-running is cheap: unchanged files are reused.

## 3. Review before reporting (don't skip)
1. Read `projects/<job>/intake-report.md`.
2. **Look at the first contact sheet of each raw clip** (`analysis/sheets/<id>/sheet-01.jpg`): right way up, the right person/scene, nothing obviously broken (black, frozen, wrong clip). Sheets carry the source time in each tile.
3. Check sync: every raw clip with sound and a recorder present should be `synced` with confidence `strong` or `ok`.
   - `not-found`: wrong/missing recorder file, or the camera had no usable sound.
   - Drift over ~40 ms across the clip means the recorder clock drifts. Note it; the cut stage must stretch or resync per segment.
4. Check the clip order (`orderBasis`) makes sense for the story; ask if unsure.

## 4. Report to the user (short)
- What came in: counts per folder, total raw length.
- Sync results, one line per clip.
- Warnings that need a decision, each with its suggested fix:
  - **VFR**: offer to write a CFR copy (new file next to the original, never overwrite). Only run the ffmpeg fix after they say yes.
  - **HDR**: proxies are tone-mapped; the final grade needs a decision later (M8).
  - **No audio / not synced**: ask for the recorder file or confirm the clip is silent B-roll.
  - **Clipping / very quiet**: note for audio polish (M5).
- Next step: transcription (M2). If it isn't built yet, say so.

## Rules
- Never modify or delete files in `inbox/`.
- Don't mark intake approved yourself; the user approves by moving on.
- If the engine returns `{error, fix}`, relay the fix in plain words.
