---
videomd: 1
name: dgjoql2blwv
description: '“DgJoQL2BlwV”. Made with (inferred): code / template render 99%, AI-generated video 1% (to confirm)'
source:
  file: DgJoQL2BlwV.mp4
  sha256: d8e3456136f3bb5fafb00d5056cbdd48f91d36f4b9611a89b2afc65018c8270f
  duration: 43.1
  size: 1080x1920
  fps: 30.0
  aspect: '9:16'
shots: 5
lang: en
made_mix:
  code_render: 0.9876
  ai_video: 0.0124
confidence: 0.78
readers:
- tools
open_questions: 6
generator:
  name: rea-video
  version: 0.1.0
---

# DgJoQL2BlwV.mp4

**Verdict** (inferred): Mixed production: code / template render 99% + AI-generated video 1%; overlays: text labels, subtitles (composited in code / an editor); audio: voice + music 107.7BPM (to confirm, leaning stock library music) + 15 sound effects; packaging: 14 subtitle lines, text labels ×2, 2 sound effects land on text / sticker pops
**Made with** (inferred, by duration): code / template render 99%, AI-generated video 1% (to confirm)
**Remake**: 2 AI video shots → 1 generation unit, 1 MiniMax H3 / H3 Max call; code render / screen capture 3 shots → 1 code project

## Next steps

- No VLM ran: if you can see images, review first: `rea-video review <this dir>` → fill `review_answers.json` → `rea-video apply-review <this dir>`
- Remake: Capsule Cinema does the generation, assembly and checks. `rea-video remake <this dir>` hands over to it, does what can be done automatically and keeps the original elsewhere; `remake/status.md` says per shot what is left. Add incoming clips to `remake/mine.json` and run it again
- Code-rendered shots are best rebuilt in code by a strong coding model (such as Claude Opus 5.5 or later, or the Gemini 4 series), optionally on HyperFrames or Remotion, from the rhythm and key frames in `video/rhythm.md`; `rea-video code-remake <this dir>` only makes a quick draft for particles / data-visualisation pictures
- AI shots: prompts are in the generation units of `video/remake.md`; for automatic generation use Capsule Cinema: `scripts/remake_reference.py prepare <this dir>`, then `run <jobs.json> --dry-run` (paid: ask the user first)

## Open questions

- The VLM did not run (No VLM; live action / AI / 3D are told apart from pixel statistics only, so confidence is limited. An agent that can see images: run rea-vi…
- Shot #1 (0.0–0.4s): AI or live action, to confirm: no 24fps-source duplicate frames and no AIGC / generator label, so the AI call rests on a clean picture with …
- Shot #2 (0.4–0.5s): AI or live action, to confirm: no 24fps-source duplicate frames and no AIGC / generator label, so the AI call rests on a clean picture with …
- No AI listened to the soundtrack: real voice versus TTS is inferred from the waveform; the effects were found on the separated effects track and their types are…
- music source to confirm: most likely stock library music (60%); how to check is under “Sound”
- voice source to confirm: most likely TTS voice-over (43%); how to check is under “Sound”

## Map

Read this page first; for detail, open only the file you need. Each line is `path | ~tokens | what is in it · when to read it`; paths are relative to this directory.

```videomd-map
video/timeline.md | 398 | Timeline: one line per shot · what a stretch says, which shots need review, how a shot was made
video/content.md | 87 | Content and structure · what it says, the narrative line, structure, the script
video/cast.md | 50 | Cast, scenes and props · reference images for characters, first-frame prompts
video/sound.md | 805 | Sound · voice, music, sound effects, beats and sources
video/rhythm.md | 203 | Rhythm and key frames · when cuts and transitions happen, shot lengths, the change curve, key frames of each shot
video/packaging.md | 723 | Packaging · subtitles, styled text, stickers, picture-in-picture: timing and style
video/remake.md | 2860 | Remake plan · generation units, shoots, code builds, real material to collect, acting and emotion
video/shots/*.md | 528 | Per-shot detail, tokens per file on average · checking one shot: what is seen, the inference and its basis, prompts, frames
breakdown.json | 43205 | Full raw data · for programs; a model rarely needs it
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
