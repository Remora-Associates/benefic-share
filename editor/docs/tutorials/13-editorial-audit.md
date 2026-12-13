# The editorial audit

Before the graphics are built, Benefic checks the plan the way an editor would: does every graphic earn its place, does something happen early, is there variety, do we still see you?

```
benefic audit my-video
benefic audit my-video --strict    # warnings fail too
```

It writes `audit-report.md` and `plan\audit.json`.

## What it checks

**Every graphic beat has a reason and a score.** The reason is one of: explain, demonstrate, evidence, example, simplify, curiosity, emphasis, momentum, memory. The score is 1-5. A stretch left on your face on purpose is marked `left_alone` with a why.

**The intro.** Something changes on screen in the first 3 seconds, and something new every 2-5 seconds for the first 30 seconds.

**Variety.**
- the same template not again within 150 seconds,
- not 3 beats in a row in the same state,
- text-led graphics at most 40 %.

**You stay on screen.** You are visible at least 70 % of the video (it fails under 65 %). Full-screen graphics and full-screen B-roll hide you; splits don't. Punch-ins count as changes.

## Reading the result

The first line says PASS or FAIL with the numbers: moments, the first change, text-led share, speaker visible. Then one line per error and warning, for example:

```
ERROR [reason] B07: no reason given
WARN  [variety] chart-bars used again 90 s after B03
```

Claude fixes the beat map and runs it again. Ask "why is that graphic there?" and the reason is in the plan.

## Related: takes with blinks lose

When the cut is planned, every retake of a line is scored on your face in its words (eyes open, face found, on the lens). A take with a blink loses to a clean one even if it isn't the last. The reason is written in `cut-candidates.md` and `cut-review.md`. (`benefic cut my-video --suggest --no-face-takes` turns it off.)
