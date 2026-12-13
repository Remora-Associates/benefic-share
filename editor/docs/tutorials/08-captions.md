# Captions

Captions are built from the cut's word timings, placed off your face and out of the way of graphics, and rendered with the graphics stage.

## Pick a look

In the job's `gfx\gfx.json`:

```
"captions": { "look": "pop" }
```

| Look | What you see |
|---|---|
| `pop` | words pop in as they are spoken (the default) |
| `karaoke` | the whole phrase, the spoken word in a pill |
| `clean` | the phrase at once, no animation |
| `highlight` | a box sweeps behind the spoken word |
| `pill` | the phrase in a light pill, words light up |
| `wipe` | each word wipes on |
| `neon` | glow, the spoken word in the accent colour |
| `slam` | one big word at a time, alternating sides |
| `stacked` | a small line, then the key words much bigger, the key word in serif italic |

All of them are on the **Effects** page (filter **Caption look**). A style preset can set its own look and caption style (case, weight, outline, shadow, box, position).

## Stacked captions

`"look": "stacked"` (from the Creator Skill Pack): up to 5 words a phrase; the big line is the key word to the end if it is near the end, else the last one or two words. Use it for the few important phrases; for every line prefer `pop` or `clean`.

## Other settings

```
"captions": { "look": "pop", "emphasis": ["swipe", "free"], "position": "lower" }
```

- `emphasis`: extra words to colour (numbers, names from the graphics and proper nouns are picked automatically, one per phrase).
- `position`: `auto` (under the face), `lower`, `center`, `upper`.
- `on: false` turns captions off (or `benefic edit my-video --no-captions`).

## Legibility and scrims

After the composite, every caption phrase is measured against the finished picture behind its letters (grade, moves, B-roll and graphics included):

- Under 3.5:1 contrast, the phrase automatically gets a **scrim** (a soft box), tuned to reach 4.5:1.
- Anything still under 3:1 fails the graphics stage.
- `"scrim": "off"` never adds boxes (a low phrase then fails: change the look); `"minContrast": 4.5` makes it stricter.

The result is in the "Legibility" lines of `gfx-review.md`.

## Subtitles file

`gfx\captions.srt` is written every build, and the export puts it in the Resolve folder.
