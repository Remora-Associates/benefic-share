---
name: clips
description: Benefic M18, clip mining. Turns one long recording (a talk, podcast, lecture, livestream, long take) into ranked short-form clips scored on a five-part rubric, lets the user pick them in the Studio, and makes each pick its own 9:16 job whose crop follows the speaker (auto-reframe). Use when the user says "find the clips", "clip this", "pull the best moments", "make shorts from this", "what's worth posting from this", gives a recording longer than about 10 minutes for short-form, or ticks clips in the Studio's Clips tab (a studio_wait item of type "clips").
---

# Clip mining (M18)

## Before you run
- The job is intaken and transcribed (`benefic intake`, `benefic transcribe`; `benefic fetch <job> <url>` for a URL: check the licence in the `.fetch.json`).
- If the parent was already cut, clips are mined from the kept words only (retakes gone). Otherwise from the whole transcript (`--from raw|cut` to force).

## 1. Suggest
```
benefic clips <job> --suggest      → clips/candidates.md (every sentence numbered S001.. with its time) + draft clips/clips.json
```

## 2. Score (your job: read the whole candidates.md)
Pick 8-12 clips that **stand alone** (25-40 s is the sweet spot, 15-60 s allowed, at least 2 min apart, different topics).
`from` / `to` are sentence ids. Score each 0-100 on:

| Part | Weight | High | Low |
|---|---|---|---|
| hook | .30 | bold/contrarian claim, curiosity gap, value promise, a question the viewer has; +5-10 for a specific number, a named thing, "I tested" | "So today I want to talk about…", opens on "and/so/but" or a pronoun with no referent |
| coherence | .25 | setup → development → resolution, no context needed | "as I said earlier", "going back to", ends mid-thought |
| emotion | .20 | conviction, surprise, humour, honest failure | monotone list of facts |
| value | .15 | a method, framework, data point, counter-intuitive insight | platitudes |
| payoff | .10 | punchline, clear reveal, a closing line | fades out, "we'll get into that later" |

Give each a `title`, two `hooks` (on-screen lines that do **not** repeat the first spoken words: they add to what's heard), and a one-line `why`. Be honest: a clip under 60 is left out (`keep: true` keeps it anyway). The windows in candidates.md are cheap signals (hook words, back-references, length), never the score.

## 3. Build + show
```
benefic clips <job>                → clips/ranked.json, clips/thumbs/*.jpg, clips/sheet.jpg, clips-report.md
```
Boundaries are snapped: start on the sentence's first word (a little air, never into the previous word), end on the next . ? ! within 3 s (+0.3 s air). FAIL = overlap, missing score, from/to wrong; CHECK = length, ends mid-sentence, close to another clip, a hook repeating the opening. Look at `clips/sheet.jpg`, then tell the user: open the Studio's **Clips** tab (▶ plays each clip from the proxy, scores per part, hooks, why), tick the keepers, press "Make the ticked clips". That reaches you through `studio_wait` as `{type: "clips", picks: [...]}`.

### Gates, lists, hook to front (M26)
Hard gates sit above the score (pack `coaching-call-clips` / `youtube-clips`):
- **Standalone clarity** (out, whatever the score): opens mid-thought ("And / But / Because / Which…"), on a pronoun with nothing before it, inside a sentence, leans on earlier context or the screen ("as I said earlier", "as you can see here", "the second one"), or coherence < 60. "So / then / anyway" openers are only a note (trim the word in the child). If it truly stands alone, say why in `"standalone": "<why>"`.
- **Sensitive content** (health, money trouble, family / private life, a named third party, exact private figures) → **Needs a yes first**, not ranked; after the yes set `"cleared": true`. Your own judgement: `"sensitive": "<why>"` (out) or `"needsYes": "<whose yes>"`.
- **Promos and dated offers** (sponsor, code, "this week only") are out unless the creator asks (`"cleared": true`).
- `clips-report.md` ends with **Needs a yes first** and **Left out (why)**; `ranked.json` has `leftOut` and `needsYes`. `--make` refuses those clips (`--force` overrides).
- **Hook to front**: every clip gets the strongest later line that stands alone (a number, a claim, a hook word, the payoff) as an *option* (`hookFront` in ranked.json, shown in the report). Name it yourself with `"hookLine": "S014"`; `"hookToFront": true` uses it: the child's cut plan plays the hook first, then the clip from its start without that line (`"hookRepeat": true` hears it again in place, as a landing). Only the speaker's words and their meaning: never a hook that promises more than the clip delivers.

## 4. Make the jobs
```
benefic clips <job> --make C03,C07 [--format 9:16|16:9|same] [--reframe face|cursor|center|fit] [--force]
```
Each clip becomes `projects/<job>-c03/`: the parent's media, proxies and transcript hard-linked (no copy, the inbox untouched), a cut plan holding just that clip (the parent's kept segments inside it if the parent was cut), `clip.json` (title, hooks, score), and, for a wider source in a 9:16 job, `"reframe": {"mode": "face"}`. Then run each child like any job: `benefic cut <child> --dry` → read cut-review.md → `benefic edit <child>`. The hooks belong in the first beat of its beat map (a `tag` or `word` graphic over the opening).

## Auto-reframe (any job: plan `"format": "9:16"` with a wider source)
`plan/cut-plan.json`: `"format": "9:16"`, `"reframe": {"mode": "face", "deadZone": 0.2, "smooth": 0.45, "maxSpeed": 0.9, "noFace": "fit", "clips": {"<clipId>": {"mode": "cursor"}}}`.
- **face**: YuNet ~6×/s on the proxy; the same person stays chosen (a face 1.8× bigger takes over); the crop moves only when the face leaves the middle (dead zone, share of the crop width each side), smoothed with no lag, under a speed limit (crop widths per second); every shot change in the source is a hard cut in the crop (never a pan across it).
- shots with **no face** (slides, screens, wide shots): `noFace: "fit"` (default) shows the whole frame over a blurred copy; `"center"` crops the middle.
- **cursor**: screen recordings: follows the pointer (small moving blob between frames).
- **center** / **fit**: fixed.
The keys are stored in `timeline.json` (V1[].reframe) and used by the proxy cut, the Studio's live edit, the export from the originals (same keys at full size, checked frame-exact) and the Resolve timeline (each clip at its crop's mean position: the export report says how far the moving crop strays; keyframe Position in Resolve if needed).
Look at a few frames of `conform/cut.mp4` yourself: the face fully in, slides readable.

## Limits (say so if it matters)
- No active-speaker switching yet: with two people in frame the crop stays on the person it started with (or a much bigger face). For podcasts with two cameras that's fine; for a two-shot, consider `fit` or a manual `clips` override.
- Resolve gets a still position per clip (fitted shots too), not the moving crop.

## Notes become rules
A note on the picks ("too salesy", "I never open with a question") goes into this skill's rubric notes; a note on the framing ("too twitchy", "follow me more closely") changes the job's plan `reframe` (deadZone, smooth, maxSpeed) and, if it should hold for every clip, `REFRAME_DEFAULTS` in `engine/lib/reframe.mjs` (log it with `benefic bake`).
