---
videomd: 1
name: dgnghidu3cv
description: '“DgNgHiDu3cv”. Made with (inferred): AI-generated video 63% (to confirm), 3D render 28%, code / template render 8%'
source:
  file: DgNgHiDu3cv.mp4
  sha256: 9c886b4fc2738d333ad17cdadf847bec7f3fff5d1a4537755b1d34faa6bd8e6e
  duration: 118.285
  size: 1080x1920
  fps: 23.976
  aspect: '9:16'
shots: 25
lang: en
made_mix:
  ai_video: 0.634
  cg_3d: 0.2846
  code_render: 0.0815
confidence: 0.495
readers:
- tools
open_questions: 27
generator:
  name: rea-video
  version: 0.1.0
---

# DgNgHiDu3cv.mp4

**Verdict** (inferred): Mixed production: live action or AI, to confirm 63% + 3D render 28% + code / template render 8%; overlays: animated sticker / GIF, styled text, text labels, static graphics, static sticker, subtitles, title (composited in code / an editor); audio: voice + music 120.2BPM (to confirm, leaning stock library music) + 38 sound effects; packaging: 45 subtitle lines, styled text ×3, title ×1, text labels ×209, stickers / GIFs ×5, 21 sound effects land on text / sticker pops
**Made with** (inferred, by duration): AI-generated video 63% (to confirm), 3D render 28%, code / template render 8%
**Remake**: 17 AI video shots + 7 3D render shots → 14 generation units, 14 MiniMax H3 / H3 Max calls; code render / screen capture 1 shot → 1 code project

## Next steps

- No VLM ran: if you can see images, review first: `rea-video review <this dir>` → fill `review_answers.json` → `rea-video apply-review <this dir>`
- Remake: Capsule Cinema does the generation, assembly and checks. `rea-video remake <this dir>` hands over to it, does what can be done automatically and keeps the original elsewhere; `remake/status.md` says per shot what is left. Add incoming clips to `remake/mine.json` and run it again
- Code-rendered shots are best rebuilt in code by a strong coding model (such as Claude Opus 5.5 or later, or the Gemini 4 series), optionally on HyperFrames or Remotion, from the rhythm and key frames in `video/rhythm.md`; `rea-video code-remake <this dir>` only makes a quick draft for particles / data-visualisation pictures
- AI shots: prompts are in the generation units of `video/remake.md`; for automatic generation use Capsule Cinema: `scripts/remake_reference.py prepare <this dir>`, then `run <jobs.json> --dry-run` (paid: ask the user first)

## Open questions

- The VLM did not run (No VLM; live action / AI / 3D are told apart from pixel statistics only, so confidence is limited. An agent that can see images: run rea-vi…
- Shot #1 (0.0–4.7s): Live action or AI, to confirm by an image model: no VLM or image-reading agent has looked at the frames yet, and frame rate, noise and devic…
- Shot #2 (4.7–6.7s): AI or live action, to confirm: only a sharpness rhythm, no duplicate frames (re-encodes leave it too) and no AIGC label, needs an image read…
- Shot #4 (12.3–17.3s): 3D render at only 56% confidence, runner-up code / template render
- Shot #5 (17.3–20.5s): AI or live action, to confirm: only a sharpness rhythm, no duplicate frames (re-encodes leave it too) and no AIGC label, needs an image re…
- Shot #6 (20.5–21.1s): Live action or AI, to confirm by an image model: no VLM or image-reading agent has looked at the frames yet, and frame rate, noise and dev…
- Shot #7 (21.1–22.4s): 3D render at only 53% confidence, runner-up code / template render
- Shot #8 (22.4–25.6s): AI or live action, to confirm: only a sharpness rhythm, no duplicate frames (re-encodes leave it too) and no AIGC label, needs an image re…
- 19 more, see the `flag` lines in `video/timeline.md`

## Map

Read this page first; for detail, open only the file you need. Each line is `path | ~tokens | what is in it · when to read it`; paths are relative to this directory.

```videomd-map
video/timeline.md | 1584 | Timeline: one line per shot · what a stretch says, which shots need review, how a shot was made
video/content.md | 87 | Content and structure · what it says, the narrative line, structure, the script
video/cast.md | 59 | Cast, scenes and props · reference images for characters, first-frame prompts
video/sound.md | 1078 | Sound · voice, music, sound effects, beats and sources
video/rhythm.md | 1487 | Rhythm and key frames · when cuts and transitions happen, shot lengths, the change curve, key frames of each shot
video/packaging.md | 4457 | Packaging · subtitles, styled text, stickers, picture-in-picture: timing and style
video/remake.md | 7252 | Remake plan · generation units, shoots, code builds, real material to collect, acting and emotion
video/shots/*.md | 651 | Per-shot detail, tokens per file on average · checking one shot: what is seen, the inference and its basis, prompts, frames
breakdown.json | 220729 | Full raw data · for programs; a model rarely needs it
shots/ | - | contact sheet, first and last frame of each shot · checking by eye
storyboard.jpg | - | storyboard of the whole video · the whole video at a glance
stems/ | - | voice, music and effects stems · listening, remaking the sound
sfx/ | - | a clip of each sound effect · finding matching effects
packaging/ | - | subtitle files, packaging timeline, sticker frames · remaking subtitles and packaging
frames/ | - | picture scenes: full-size frames, the drawn layer cut out and sampled, measurements · remaking rendered pictures
audio.png | - | waveform and beat chart · seeing the rhythm
```

## How to read

- One shot per line: `#<n> start-end (s) | key value | …`. A key ending in `~` is the tools' inference; keys without it are visible on screen or measured directly.
- `story` job in the story and the point · `seen` what is on screen · `act` acting (emotion, strength, face) · `camera` camera move · `overlay` overlays · `made~` how it was made (inferred) · `material~` where the material came from (inferred) · `remake` remake route · `flag` needs a second look
- Full detail for a shot is in `video/shots/<n>.md` (e.g. `video/shots/07.md`).
- What is “seen” can be checked against the frames; what is “inferred” is the tools' and image readers' judgement, with the basis in each shot file. When they disagree, trust the frames.
