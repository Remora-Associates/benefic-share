---
name: sound
description: Benefic stage 8 (M9), SFX and music. Sound effects on every graphic from a role-tagged library (the 234-sound Digital Empire pack + your own), levelled against the voice, kept off cuts and apart; a music bed cut on bar lines with its drop on the biggest reveal, ducked under the voice; mastered to -14 LUFS / -1.5 dBTP and measured from the written file; stems for Resolve; live and editable in the Studio (drag cues, levels, mute/solo). Use after graphics/colour when the user says "add sound", "sound effects", "music", "mix it", "the music is too loud", "move that whoosh", or "next" after the grade.
---

# SFX & music (M9)

**Method brain (B7):** Z:\Remora Associates\CLAUDE CODE\OS SYSTEM\EDITOR\BRAINS\short-form-academy\brain\editing.md §10: speed mode = no music/SFX; premium = music low-passed under the voice, 2-3 drops per 60-90 s at but/therefore pivots, SFX barely audible; hook line 2 = metallic riser (assets/sfx/kallaway/); course music in assets/music/kallaway/ is NOT cleared for posting (LICENCE.md). User rules and the style win (docs/SFA-BRAIN.md).

"Sound is felt, not heard." Gate: graphics or colour done (or skipped). The voice is the polished one from M5.

## 1. Suggest
```
benefic sound <job> --suggest          # --replan redoes the rule cues (keeps your own and edited ones)
benefic sound --roles                  # the SFX roles and how many sounds each has
```
Writes `sound/cues.json` from the rules in `presets/default/sound.json` and the built graphics (`gfx/spec.json`):
- **Landing by kind** (hero_word → impact, tag/list/logos → pop, count/diagram → swish, stat → whoosh, cta → ding…); **full-screen panels** swipe in and out; **a sound per item** (list/diagram → click, count → pop, stat → tick, cta → pluck).
- **Keywords** swap the landing: money words → money (cha-ching), mistake/myth → error, AI/tech → glitch.
- A **riser into the biggest reveal** (stat > count > hero_word…, middle of the video preferred; `sfx.reveal` to pick one) when the run-up is free.
- Every sound is placed by its **hit** (the loudest 23 ms of the file), so whooshes and risers swell into the moment.
- **Never on a cut** (a landing moves just after it, a step is dropped), **0.15 s minimum gap** (landing beats step), **density cap** 22/min. Dropped cues are listed with the reason.
Read the list; change what doesn't fit the words.

## 2. Edit the cues
`sound/cues.json`: per cue `role`, `file` (null = the role's next sound; or a path under `assets/sfx/`), `trimDb`, `nudge` (s), `"off": true`; add `{"t": 33.2, "role": "pop"}` cues of your own. Anchored cues follow their graphic when it moves. `sound/sound.json`: `music.source` (`auto` = the job's music, an inbox music asset id, a path, or `none`), `music.underLu` (bed under the voice, 19.5), `music.duck`, `sfx.levelDb`, `sfx.reveal`, `mix.voice|sfx|music` (dB).
Or the user does it in the **Studio**: drag cues in the **SFX lane**, the **Sound tab** has stem levels with mute/solo, each cue's role and on/off, and "+ cue at playhead"; all heard at once; **Save & render** writes the files and renders (you get a `sound` item from `studio_wait`).

## 3. Render + measure
```
benefic sound <job>          # --no-mux = stems + master only
```
- **SFX stem**: each cue at `voice loudest 23 ms + role level − 8 dB` (Club levels).
- **Music**: beat grid, **drop = the biggest bar-energy jump, placed on the reveal** (whole beats when the graphics were snapped to this track, so they stay on the beat); if the drop sits later in the video than in the track, the bars before it loop so the music still comes in at the start; a track that runs out loops on bar lines (30 ms crossfades); fades; **sidechain duck** keyed by the voice; bed set to 19.5 LU under the voice. **M52 hits:** when the beat map snapped graphics to music hits (`"snap": "onset"`) the music stays where the plan put it (no drop move) and the report checks "graphics still on their music hits" (1 frame); `sfx.onHits` (`"auto"` = 0.08 s in that case, a number forces it, 0 = off) moves a cue onto a strong hit nearby, never onto a cut (`why` says `· on a music hit`).
- **Master**: one gain + true-peak limiter (latency compensated) to −14 LUFS / −1.5 dBTP, corrected until the file is on target; `conform/cut-mix.mp4` = the final picture + the master (video copied).
- **Stems** at master gain (`sound/stems/voice|sfx|music.wav`): their sum is the master before the limiter (for the Resolve export, M11).
- `sound-report.md` checks, from the written files: loudness, true peak, **every graphic has a sound**, gaps, nothing on a cut, density, **each cue against the voice's loudest 23 ms nearby** (never over it), **duck depth under words**, bed level, drop on the reveal, graphics still on the beat. Fix the cues or levels, not the checks.
- When graphics are rebuilt or the grade re-rendered, the mix is re-muxed onto the new picture by itself; if the graphics *moved*, the stage turns **stale**: run `benefic sound <job>` again.

## Studio
Live edit plays the mix from Web Audio (stems + every cue from its own file, the same gains as the render: measured equal to 0.002%); **M** / the Mix button switches to the plain voice. "Rendered" plays `cut-mix.mp4`. The MUSIC lane shows the bed, loop joins (white) and the drop (red). Approve: **sound**.

## Notes become rules
"Too many clicks", "no money sound", "music louder": change `presets/default/sound.json` (steps, keywords, levels, `music.underLu`) with the user's OK, logged in `docs/01-PLANNING-PROCESS.md`. Their own sounds go anywhere under `assets/sfx/` (role from the file/folder name; pin roles in `assets/sfx/roles.json`); music in the job's `inbox/<job>/music/`.

## M23: SFX picked by meaning
- `sound.json` `sfx.keywords` rows `{ match (regex on what is said + the graphic's words), role, kinds }`; `kinds: ["*"]` = any graphic. Default rows cover every role in the Digital Empire pack: money, error, glitch, notify (notification / DM / inbox), question (? / why / what if), tick (clock / minutes / deadline / daily), glass, heartbeat (nervous / pressure), page (book / document / notes), paper (contract / receipt / form), zap (instant / energy / fast), funny, bell (ring / alarm), computer, scroll (feed / reels), shutter (photo / screenshot), switch, boom (huge / million), ding (done / success). The first matching row wins, so put specific rows first in a preset; the cue's `why` says which word fired it.
