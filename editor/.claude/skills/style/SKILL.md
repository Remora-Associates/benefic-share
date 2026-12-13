---
name: style
description: Benefic M12, presets and style sampling. Pick a style for a job (benefic preset), make a new style preset from a reference video or URL (benefic style --from: measured pacing, captions, colour, sound → a draft preset + sheets + analyst briefs), finish it with analyst subagents and a verifier, then prove it with an edit (benefic style --compare). Also the Creator Skill Pack looks (presets/pack-*). Use when the user says "make it look like this video", "copy this style", "use the business reel look", "new preset", "which styles do I have", "match this creator", or gives a reference link.
---

# Presets & style sampling (M12)

A **preset** is `presets/<style>/` holding only what differs from `presets/default/`:
`preset.json` (name, label, `extends`, format, status, `notReproduced`), `design.json` (tokens, fonts, **captions**), `beatmap.json`, `grade.json`, `sound.json`, `audio.json`, `export.json`, `STYLE.md` (the style in words), `reference/` (if sampled), `analysts/`.
Every stage reads: engine defaults ← `presets/default/<stage>.json` ← `profile.json` ← the style chain (base first) ← the job's own file (`grade/grade.json`, `sound/sound.json`, `gfx/gfx.json` captions).

## Use a style
```
benefic preset                       # list (status: base | imported | draft | verified)
benefic preset --check <style>       # tokens, fonts on disk, caption look, grade look, SFX roles
benefic preset <job> <style>         # marks audio..export stale; sets aside job files that held the old numbers (*.before-<style>.json)
```
Then re-run the stale stages in order. **The beat map must obey the new style's ceilings** (rewrite `plan/beatmap.json`; a style with `maxGraphicsPerMin: 0` means every beat is `face`). After a switch run `benefic sound <job> --suggest --replan` so old cues for gone graphics are dropped.

## Make a style from a reference
```
benefic style <name> --from <url|file> [--from …] [--section 0-60] [--label "…"]
```
yt-dlp (in `engine/py/.venv`, on Z:) or a local file → `presets/<name>/reference/` (video, wav, WhisperX transcript cached) → measured (`measure.json`):
- pacing: hard cuts at the native rate, cuts/min, words/min
- captions: rows dense with bright glyph edges, **ignoring anything that stays put for 3 s** (wallpaper, logos); centre `y`, size (px at 1080), words per phrase (a phrase starts when text appears, jumps or shrinks), `builds` (words appear as spoken → look `pop`), outline (a thin dark ring; `null` on dark backgrounds = can't tell)
- colour (shared with the grade, `engine/lib/colourstats.mjs`): luma, `satRatio` (colourfulness for the brightness), `neutralWarmth` (white balance on near-neutral pixels), clipped
- sound: music bed and SFX from the pauses between words, **`null` = unsure** when there are under 3 s of pauses (fast talkers). Then the audio analyst decides from `ref-N-spectrum.png`.
Drafts the preset files (`_measured` notes in each) and `analysts/{captions,type,layout,motion,colour,audio,pacing}.md`. Files with `"_locked": true` are never overwritten by a re-run; `STYLE.md` is kept once written.

The grade takes a **`match`** target (`satRatio`, `neutralWarmth`, `luma`). `benefic grade` solves saturation / temperature / exposure on 12 frames of the job (`grade/match.json`, used by the Studio too). Brightness only moves as far as the highlights allow. A scene that can't reach a target is reported, never forced.

## Study a creator from many reels (M43)
`benefic style <name> --from <folder>` (5-10 of their reels; files and URLs mix): every reel measured the same way, then `reference/study.json` and a block in STYLE.md: what most reels do (majority), the **exceptions** (which reel breaks it, by how much), **the first 3 s** on their own, and **3 things that make it different** (against the other studied styles, else typical reels). Dated **Standing rules** are added to STYLE.md once (a re-study adds, never rewrites; change one only on the user's word, then date it). Then look at each reel's sheet and hook sheet: confirm or correct the numbers, write "In words", and say which exceptions are deliberate variety (keep as options) and which are one-offs (ignore).

## The measured method (serious styles)
1. Look at `reference/ref-N-hook.jpg` (first 6 s at 5 fps) and `ref-N-sheet.jpg` yourself.
2. Run analyst subagents **in one message, in the background**, each given one or more briefs from `analysts/*.md`. Three groups are enough: captions+type, layout+motion+pacing, colour+audio. Each writes `analysts/<group>.answer.json` (`findings`, `set`, `cannot`, `confidence`).
3. **You are the verifier**: check every answer against `measure.json` and the frames. Known traps:
   - an analyst "correcting" a measured size without measuring;
   - SFX guessed from cuts;
   - a fallback ceiling of 1 when the reference has no graphics.
   Merge into the preset files. Write `STYLE.md` "In words" and `notReproduced`. Set `"_locked": true`, then `benefic preset --check`.
4. Prove it: `benefic preset <job> <name>` → re-run the stages → `benefic export <job>` → `benefic style <name> --compare <job>`:
   - the same measures on the edit, ±tolerances, a side-by-side sheet;
   - MATCHES needs 80% of the scored measures;
   - brightness and loudness are informational (scene / raw file).

   Tune by the measures, not by eye: both sides use the same estimator, so its bias cancels (e.g. raise `captions.size` until the measured px match). Look at `side-by-side.jpg`: the numbers can't see fonts, layouts or motion. Set `preset.json` `status: "verified"` with the result.

## Effect-by-effect recreation (what a preset can't do yet)
`notReproduced` lists them (e.g. B-roll cutaways, stacked mixed-size hooks, punch-ins). Recreate **one effect at a time**:
- a custom graphic template in `presets/<style>/templates/<name>.js`, the same contract as `gfx/custom/` (see `.claude/skills/graphics`);
- or a new engine knob. Build it, show the user, add it to the preset, re-compare.
Never claim a style "matches" on the strength of things it can't do.

## Creator Skill Pack looks
`presets/pack-*` (11 styles) were read from the pack's engines: business, personal, fitted-stacked, broll-stacked, explainer, glass-explainer (extends explainer), visual-essay, image-cluster, ranking, educational (16:9), split-document (16:9).
- **What's shared:** pack colours, Playfair Display Italic emphasis (`assets/fonts`, OFL), -0.05 em tracking, the pack's SFX density.
- **What's yours:** the pack's main/caption font and accent come from your profile, which isn't set up, so Inter and Benefic's accent stand in.
- **What's missing:** each `STYLE.md` lists what isn't reproduced.

## Caption knobs (design.json "captions")
`look` pop|karaoke|clean|word, `size`, `maxWords`, `maxChars`, `maxLines`, `case`, `weight`, `stroke`, `shadow`, `box` none|phrase, `position` auto|lower|center|upper, `y`, `color`/`nowColor`/`emphColor` (token names), `emphStyle` color|serif|big|serif-big, `emphScale`, `maxEmphasis`, `tracking` (em), `align` center|left, `lineHeight`, `hold`.
