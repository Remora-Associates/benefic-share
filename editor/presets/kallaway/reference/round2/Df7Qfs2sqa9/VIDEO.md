---
videomd: 1
name: df7qfs2sqa9
description: '“Df7Qfs2sqa9”. Made with (inferred): AI-generated video 91% (to confirm), 3D render 9%'
source:
  file: Df7Qfs2sqa9.mp4
  sha256: 492e1ce3789271113d4da2780319b1d762f250aa786051a32ed1421be59b7a30
  duration: 123.292
  size: 1080x1920
  fps: 24.0
  aspect: '9:16'
shots: 28
lang: en
made_mix:
  ai_video: 0.9077
  cg_3d: 0.0923
confidence: 0.531
readers:
- tools
open_questions: 32
generator:
  name: rea-video
  version: 0.1.0
---

# Df7Qfs2sqa9.mp4

**Verdict** (inferred): Mixed production: live action or AI, to confirm 91% + 3D render 9%; overlays: styled text, text labels, static graphics, static sticker, subtitles, title (composited in code / an editor); audio: voice + music 129.2BPM (to confirm, leaning stock library music) + 23 sound effects; packaging: 21 subtitle lines, styled text ×14, text labels ×314, stickers / GIFs ×1, 17 sound effects land on text / sticker pops
**Made with** (inferred, by duration): AI-generated video 91% (to confirm), 3D render 9%
**Remake**: 27 AI video shots + 1 3D render shot → 16 generation units, 16 MiniMax H3 / H3 Max calls

## Next steps

- No VLM ran: if you can see images, review first: `rea-video review <this dir>` → fill `review_answers.json` → `rea-video apply-review <this dir>`
- Remake: Capsule Cinema does the generation, assembly and checks. `rea-video remake <this dir>` hands over to it, does what can be done automatically and keeps the original elsewhere; `remake/status.md` says per shot what is left. Add incoming clips to `remake/mine.json` and run it again
- AI shots: prompts are in the generation units of `video/remake.md`; for automatic generation use Capsule Cinema: `scripts/remake_reference.py prepare <this dir>`, then `run <jobs.json> --dry-run` (paid: ask the user first)

## Open questions

- The VLM did not run (No VLM; live action / AI / 3D are told apart from pixel statistics only, so confidence is limited. An agent that can see images: run rea-vi…
- Shot #1 (0.0–2.1s): Live action or AI, to confirm by an image model: no VLM or image-reading agent has looked at the frames yet, and frame rate, noise and devic…
- Shot #2 (2.1–3.7s): Live action or AI, to confirm by an image model: no VLM or image-reading agent has looked at the frames yet, and frame rate, noise and devic…
- Shot #3 (3.7–9.5s): Live action or AI, to confirm by an image model: no VLM or image-reading agent has looked at the frames yet, and frame rate, noise and devic…
- Shot #4 (9.5–11.3s): AI or live action, to confirm: only a sharpness rhythm, no duplicate frames (re-encodes leave it too) and no AIGC label, needs an image rea…
- Shot #5 (11.3–17.8s): Live action or AI, to confirm by an image model: no VLM or image-reading agent has looked at the frames yet, and frame rate, noise and dev…
- Shot #6 (17.8–19.7s): AI or live action, to confirm: only a sharpness rhythm, no duplicate frames (re-encodes leave it too) and no AIGC label, needs an image re…
- Shot #7 (19.7–27.3s): Live action or AI, to confirm by an image model: no VLM or image-reading agent has looked at the frames yet, and frame rate, noise and dev…
- 24 more, see the `flag` lines in `video/timeline.md`

## Map

Read this page first; for detail, open only the file you need. Each line is `path | ~tokens | what is in it · when to read it`; paths are relative to this directory.

```videomd-map
video/timeline.md | 1692 | Timeline: one line per shot · what a stretch says, which shots need review, how a shot was made
video/content.md | 87 | Content and structure · what it says, the narrative line, structure, the script
video/cast.md | 65 | Cast, scenes and props · reference images for characters, first-frame prompts
video/sound.md | 701 | Sound · voice, music, sound effects, beats and sources
video/rhythm.md | 1531 | Rhythm and key frames · when cuts and transitions happen, shot lengths, the change curve, key frames of each shot
video/packaging.md | 4232 | Packaging · subtitles, styled text, stickers, picture-in-picture: timing and style
video/remake.md | 6777 | Remake plan · generation units, shoots, code builds, real material to collect, acting and emotion
video/shots/*.md | 637 | Per-shot detail, tokens per file on average · checking one shot: what is seen, the inference and its basis, prompts, frames
breakdown.json | 234183 | Full raw data · for programs; a model rarely needs it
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
