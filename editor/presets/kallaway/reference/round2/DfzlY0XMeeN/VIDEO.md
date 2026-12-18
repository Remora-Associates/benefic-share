---
videomd: 1
name: dfzly0xmeen
description: '“DfzlY0XMeeN”. Made with (inferred): AI-generated video 92% (to confirm), code / template render 8%'
source:
  file: DfzlY0XMeeN.mp4
  sha256: 3112cc74ad6b64a6451d36d930cc1a3f47095070a0a2e28e75312d73b4cdb83b
  duration: 38.8
  size: 1080x1920
  fps: 25.0
  aspect: '9:16'
shots: 9
lang: en
made_mix:
  ai_video: 0.9227
  code_render: 0.0773
confidence: 0.556
readers:
- tools
open_questions: 12
generator:
  name: rea-video
  version: 0.1.0
---

# DfzlY0XMeeN.mp4

**Verdict** (inferred): Mixed production: live action or AI, to confirm 92% + code / template render 8%; overlays: styled text, text labels, static graphics, subtitles, title (composited in code / an editor); audio: voice + music 103.4BPM (to confirm, leaning stock library music) + 5 sound effects; packaging: 9 subtitle lines, styled text ×2, title ×1, text labels ×139, 4 sound effects land on text / sticker pops
**Made with** (inferred, by duration): AI-generated video 92% (to confirm), code / template render 8%
**Remake**: 8 AI video shots → 5 generation units, 5 MiniMax H3 / H3 Max calls; code render / screen capture 1 shot → 1 code project

## Next steps

- No VLM ran: if you can see images, review first: `rea-video review <this dir>` → fill `review_answers.json` → `rea-video apply-review <this dir>`
- Remake: Capsule Cinema does the generation, assembly and checks. `rea-video remake <this dir>` hands over to it, does what can be done automatically and keeps the original elsewhere; `remake/status.md` says per shot what is left. Add incoming clips to `remake/mine.json` and run it again
- Code-rendered shots are best rebuilt in code by a strong coding model (such as Claude Opus 5.5 or later, or the Gemini 4 series), optionally on HyperFrames or Remotion, from the rhythm and key frames in `video/rhythm.md`; `rea-video code-remake <this dir>` only makes a quick draft for particles / data-visualisation pictures
- AI shots: prompts are in the generation units of `video/remake.md`; for automatic generation use Capsule Cinema: `scripts/remake_reference.py prepare <this dir>`, then `run <jobs.json> --dry-run` (paid: ask the user first)

## Open questions

- The VLM did not run (No VLM; live action / AI / 3D are told apart from pixel statistics only, so confidence is limited. An agent that can see images: run rea-vi…
- Shot #1 (0.0–3.0s): code / template render at only 37% confidence, runner-up AI-generated video
- Shot #2 (3.0–5.7s): Live action or AI, to confirm by an image model: no VLM or image-reading agent has looked at the frames yet, and frame rate, noise and devic…
- Shot #3 (5.7–9.6s): AI or live action, to confirm: only a sharpness rhythm, no duplicate frames (re-encodes leave it too) and no AIGC label, needs an image read…
- Shot #4 (9.6–19.4s): Live action or AI, to confirm by an image model: no VLM or image-reading agent has looked at the frames yet, and frame rate, noise and devi…
- Shot #5 (19.4–21.6s): AI or live action, to confirm: only a sharpness rhythm, no duplicate frames (re-encodes leave it too) and no AIGC label, needs an image re…
- Shot #6 (21.6–29.6s): AI or live action, to confirm: only a sharpness rhythm, no duplicate frames (re-encodes leave it too) and no AIGC label, needs an image re…
- Shot #7 (29.6–32.2s): AI or live action, to confirm: only a sharpness rhythm, no duplicate frames (re-encodes leave it too) and no AIGC label, needs an image re…
- 4 more, see the `flag` lines in `video/timeline.md`

## Map

Read this page first; for detail, open only the file you need. Each line is `path | ~tokens | what is in it · when to read it`; paths are relative to this directory.

```videomd-map
video/timeline.md | 638 | Timeline: one line per shot · what a stretch says, which shots need review, how a shot was made
video/content.md | 87 | Content and structure · what it says, the narrative line, structure, the script
video/cast.md | 52 | Cast, scenes and props · reference images for characters, first-frame prompts
video/sound.md | 654 | Sound · voice, music, sound effects, beats and sources
video/rhythm.md | 519 | Rhythm and key frames · when cuts and transitions happen, shot lengths, the change curve, key frames of each shot
video/packaging.md | 4224 | Packaging · subtitles, styled text, stickers, picture-in-picture: timing and style
video/remake.md | 4248 | Remake plan · generation units, shoots, code builds, real material to collect, acting and emotion
video/shots/*.md | 639 | Per-shot detail, tokens per file on average · checking one shot: what is seen, the inference and its basis, prompts, frames
breakdown.json | 88448 | Full raw data · for programs; a model rarely needs it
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
