# Chase Chappell style: brief (2026-12-11, not started)

**Status:** this is a brief only. No preset exists yet. Building one needs footage measured and looked at frame by frame, which a transcript can't give. Per Benefic hard rule 10, it waits for Matthew's go.

**The ask.** On 2026-12-09 Matthew sent 27 @realchasechappell reels. He wanted his videos made into a Benefic style, the way `presets/kallaway` and `presets/tristanjones` were (memory note `chasechappell-style.md`). The script side is done: see `ROBONUGGET\knowledge-base\reference\creators\chasechappell.md` and the /hooks library, both added 2026-12-11.

## What we already know (audio and transcripts only)

These were computed on 2026-12-11 from the 24 WhisperX transcripts in `.cache/downloads/realchasechappell/`.
- **Pace:** median 213 words a minute (187 to 244).
- **Length:** median 71 s (34 to 145 s); 17 of the 24 run over 60 s.
- **First word:** speech starts by 0.07 s in every reel, so there is no silent or visual-only open.
- **CTA:** 20 of 24 end on "Comment <keyword> and I'll send you…". The other 4 end on an engagement question or ask.
- **What the words suggest, not yet confirmed on screen:** a lot of talk-over of on-screen proof. He says "look at their websites", "just look at how close we can get", and walks through ad libraries, landing pages, pop-ups and AI video results. That points to screen recordings or B-roll over a talking head, but nobody has looked at a frame yet.

## What has to be measured (not known)

Layout and framing, captions (font, size, position, words per phrase), cut rate, B-roll and screen-recording share, zooms, colour, music and SFX. That is the `benefic style` measured method (`.claude/skills/style/SKILL.md`, "Study a creator from many reels (M43)" and "The measured method").

## Proposed steps (on Matthew's go)

1. **Move the reels out of `.cache`.** Copy the 24 talking reels (not the 3 silent carousel clips Df5g*) to `presets/chasechappell/reference/` so a cache cleanup can't remove them. Kallaway's hold-outs were moved for the same reason.
2. **Pick the study set and the hold-outs.** Study 8 to 10 reels, one or two from each of his six script structures listed in the creators file. Hold out 3 that are never studied: for example one teardown, one versus and one tool demo.
3. **Measure.** `benefic style chasechappell --from <folder of the study set> --label "Chase Chappell"`. This writes `measure.json`, `study.json`, the sheets and the analyst briefs.
4. **Look and verify.** Look at every hook sheet and contact sheet. Run the 3 analyst groups (captions+type, layout+motion+pacing, colour+audio), then verify them against `measure.json`. Write STYLE.md "In words" and `notReproduced`.
5. **Write a BUILD-PLAN.** Write `presets/chasechappell/BUILD-PLAN.md` with milestones (preset files, then any engine or template work), like Kallaway's K1 to K7 and Tristan Jones's T1 to T7. Each milestone waits for a go.
6. **Prove it.** Cut a copy of a real job in the style, then run `benefic style chasechappell --compare <job>` against the hold-outs.

## Open questions for Matthew

- Is this a full style (engine work, like Kallaway), or a lighter preset that only sets captions, pace and sound?
- Is it 9:16 only?
- Should it sit next to the "kallaway" preset or extend it? Decide once the measurements show how close the two are.

## The 3 reels not covered

The 3 other links were re-checked with yt-dlp on 2026-12-11:
- DboXytRJj10 is an image post with no video.
- DcgssRskZFe is a carousel, and every item returns "No video formats found".
- Df5hJ_piXgp is a carousel of three silent 8 to 12 s clips, with no speech.

None of them can feed a style or a script.
