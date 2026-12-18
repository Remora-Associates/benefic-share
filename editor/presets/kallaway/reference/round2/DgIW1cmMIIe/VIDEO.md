---
videomd: 1
name: dgiw1cmmiie
description: '“DgIW1cmMIIe”. Made with (inferred): AI-generated video 54% (to confirm), 3D render 46%'
source:
  file: DgIW1cmMIIe.mp4
  sha256: 7b77dae88373e552cf052ea509c796db7fef5e1170cf32652e846186bc6e7c0f
  duration: 117.75
  size: 1080x1920
  fps: 24.0
  aspect: '9:16'
shots: 21
lang: en
made_mix:
  ai_video: 0.5432
  cg_3d: 0.4568
confidence: 0.484
readers:
- tools
open_questions: 25
generator:
  name: rea-video
  version: 0.1.0
---

# DgIW1cmMIIe.mp4

**Verdict** (inferred): Mixed production: live action or AI, to confirm 54% + 3D render 46%; overlays: text labels, static graphics, subtitles, title (composited in code / an editor); audio: voice + music 107.7BPM (to confirm, leaning stock library music) + 21 sound effects; packaging: 46 subtitle lines, styled text ×1, text labels ×316, 16 sound effects land on text / sticker pops
**Made with** (inferred, by duration): AI-generated video 54% (to confirm), 3D render 46%
**Remake**: 16 AI video shots + 5 3D render shots → 13 generation units, 15 MiniMax H3 / H3 Max calls

## Next steps

- No VLM ran: if you can see images, review first: `rea-video review <this dir>` → fill `review_answers.json` → `rea-video apply-review <this dir>`
- Remake: Capsule Cinema does the generation, assembly and checks. `rea-video remake <this dir>` hands over to it, does what can be done automatically and keeps the original elsewhere; `remake/status.md` says per shot what is left. Add incoming clips to `remake/mine.json` and run it again
- AI shots: prompts are in the generation units of `video/remake.md`; for automatic generation use Capsule Cinema: `scripts/remake_reference.py prepare <this dir>`, then `run <jobs.json> --dry-run` (paid: ask the user first)

## Open questions

- The VLM did not run (No VLM; live action / AI / 3D are told apart from pixel statistics only, so confidence is limited. An agent that can see images: run rea-vi…
- Shot #1 (0.0–5.5s): Live action or AI, to confirm by an image model: no VLM or image-reading agent has looked at the frames yet, and frame rate, noise and devic…
- Shot #2 (5.5–6.8s): AI or live action, to confirm: only a sharpness rhythm, no duplicate frames (re-encodes leave it too) and no AIGC label, needs an image read…
- Shot #3 (6.8–25.0s): 3D render at only 41% confidence, runner-up AI-generated video
- Shot #4 (25.0–29.5s): AI or live action, to confirm: only a sharpness rhythm, no duplicate frames (re-encodes leave it too) and no AIGC label, needs an image re…
- Shot #5 (29.5–31.9s): AI or live action, to confirm: only a sharpness rhythm, no duplicate frames (re-encodes leave it too) and no AIGC label, needs an image re…
- Shot #6 (31.9–36.4s): Live action or AI, to confirm by an image model: no VLM or image-reading agent has looked at the frames yet, and frame rate, noise and dev…
- Shot #7 (36.4–39.1s): 3D render at only 47% confidence, runner-up AI-generated video
- 17 more, see the `flag` lines in `video/timeline.md`

## Map

Read this page first; for detail, open only the file you need. Each line is `path | ~tokens | what is in it · when to read it`; paths are relative to this directory.

```videomd-map
video/timeline.md | 1325 | Timeline: one line per shot · what a stretch says, which shots need review, how a shot was made
video/content.md | 87 | Content and structure · what it says, the narrative line, structure, the script
video/cast.md | 58 | Cast, scenes and props · reference images for characters, first-frame prompts
video/sound.md | 789 | Sound · voice, music, sound effects, beats and sources
video/rhythm.md | 1232 | Rhythm and key frames · when cuts and transitions happen, shot lengths, the change curve, key frames of each shot
video/packaging.md | 4112 | Packaging · subtitles, styled text, stickers, picture-in-picture: timing and style
video/remake.md | 5477 | Remake plan · generation units, shoots, code builds, real material to collect, acting and emotion
video/shots/*.md | 640 | Per-shot detail, tokens per file on average · checking one shot: what is seen, the inference and its basis, prompts, frames
breakdown.json | 199216 | Full raw data · for programs; a model rarely needs it
shots/ | - | contact sheet, first and last frame of each shot · checking by eye
storyboard.jpg | - | storyboard of the whole video · the whole video at a glance
stems/ | - | voice, music and effects stems · listening, remaking the sound
sfx/ | - | a clip of each sound effect · finding matching effects
packaging/ | - | subtitle files, packaging timeline, sticker frames · remaking subtitles and packaging
audio.png | - | waveform and beat chart · seeing the rhythm
```

## How to read

- One shot per line: `#<n> start-end (s) | key value | …`. A key ending in `~` is the tools' inference; keys without it are visible on screen or measured directly.
- `story` job in the story and the point · `seen` what is on screen · `act` acting (emotion, strength, face) · `camera` camera move · `overlay` overlays · `made~` how it was made (inferred) · `material~` where the material came from (inferred) · `remake` remake route · `flag` needs a second look
- Full detail for a shot is in `video/shots/<n>.md` (e.g. `video/shots/07.md`).
- What is “seen” can be checked against the frames; what is “inferred” is the tools' and image readers' judgement, with the basis in each shot file. When they disagree, trust the frames.
