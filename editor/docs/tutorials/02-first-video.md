# Your first video, end to end

The whole edit is one resumable loop. You can stop at any point and pick it up later, from any session.

## 1. Drop the files and ask

1. `benefic new my-video`, then drop the camera files in `raw\` and the mic WAV in `audio\` (see [Getting started](01-getting-started.md)).
2. Tell Claude: **"edit my-video"**.
3. Claude asks once:
   - **Style**: the default, a pack look (`pack-business`, `pack-personal`…), a style you sampled, or "make one from a reference". `benefic preset` lists them.
   - **Layers**: full (graphics, captions, colour, SFX, music), captions only, clean cut (cut + voice only), or custom.
   - **Music**: auto (from `inbox\my-video\music\` or `assets\music\`), none, or a named file.
   - **Gates**: which stages you approve yourself. Default: cut, beat map, graphics, colour, sound, review.

Behind the scenes that becomes one setup command, for example:

```
benefic edit my-video --preset pack-business --music none --gates cut,review
benefic edit my-video --clean-cut
```

## 2. The loop

Claude runs:

```
benefic edit my-video --go
```

It runs every engine step back to back and stops when someone is needed. `benefic edit my-video` (no `--go`) shows the status: every step ✓ done, → next, · later.

The order is: intake → transcribe → cut → audio → beat map → graphics and captions → colour → SFX and music → review → export.

## 3. What each stop means

| The loop stops on | What it means | Who acts |
|---|---|---|
| **claude** | a judgement step: `cut-plan` (choose takes), `cut-check` (read the cut review), `beatmap-write` (plan what goes on screen), `gfx-tune` (graphic text), `grade-look` (pick the colour), `sound-check`, `qa-look` (look at the QA frames) | Claude, then `benefic edit my-video --done <step>` |
| **gate** | a stage is ready for your approval: cut, beat map, graphics, colour, sound or review | **you**, in the Studio |
| **failed** | a command or its own check said FAIL or NEEDS A LOOK | Claude reads the report and fixes the cause |
| **finished** | the MP4 and the DaVinci Resolve folder are in `projects\my-video\exports\` | done |

## 4. At a gate

1. Claude opens the video in the Studio and tells you what to look at.
2. Play it. Leave notes on the picture where something should change (see [Reviewing in the Studio](03-reviewing-in-the-studio.md)).
3. Click **Send to Claude**. Claude fixes each note at the right stage and marks it fixed.
4. When the stage is right, click **Approve** in the top bar. The loop moves on.

Claude never approves a gate you kept. Stages you took out of the gates are approved automatically, but only when their own checks passed.

## 5. Changing course

- "No music after all": `benefic edit my-video --no-music` (the stage is skipped, the export leaves it out). Same with `--no-graphics`, `--no-captions`, `--no-color`, `--no-sfx`.
- "Use another style": `benefic edit my-video --preset pack-personal`. Everything after the cut goes stale and the loop redoes it.
- A note that changes the cut: the cut is re-rendered and everything after it walks through again.

## 6. The result

`projects\my-video\exports\` holds the final MP4 (rendered once from the camera originals, not the 540p previews) and `my-video-resolve\` for DaVinci Resolve. See [Exporting](12-exporting-resolve-deliverables.md).
