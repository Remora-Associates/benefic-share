# Sound: SFX by meaning, music

"Sound is felt, not heard." Benefic adds sound effects to graphics and a music bed under the voice, then masters the whole mix.

## 1. The voice first

```
benefic audio my-video
```

polishes the cut's voice (breaths, hum, noise, de-ess, compression) to -16 LUFS and measures before / after (`audio-report.md`, with an A/B file). Options: `--enhance` (stronger speech denoise for noisy rooms), `--level` (evens out a drifting voice), `--declick` (mouth clicks). Clipped peaks are repaired automatically.

## 2. Sound effects by meaning

The library is the **Digital Empire SFX Pack** (234 sounds) in `assets\sfx\`. Every file has a **role** by what it means: whoosh, swish, swipe-in, pop, click, ding, money, notify, question, riser, impact, glitch, tick, page, shutter… See them all:

```
benefic sound my-video --roles
```

or on the **Effects** page (filter **Sound**; click a card to listen).

```
benefic sound my-video --suggest
```

writes a cue for every graphic in `sound\cues.json`: a landing sound by the graphic's kind, a sound per list item, swipes on full-screen panels, a riser into the biggest reveal, and sounds picked by the words (a price gets money, a deadline gets a clock tick, a question gets a question sound). Each sound is placed so its **hit** lands on the moment.

Change a cue by hand, or in the Studio's SFX lane / Sound tab:

```
{"cues": [{ "t": 12.3, "role": "whoosh" }, { "anchor": { "g": "B07", "ev": "land" }, "role": "pop", "trimDb": -3 }]}
```

Your own sounds: drop them anywhere under `assets\sfx\` (the role comes from the file or folder name), or pin roles in `assets\sfx\roles.json`.

## 3. Music

Put a track in `inbox\my-video\music\` (or `assets\music\`), or choose with `benefic edit my-video --music <file>` / `--music none`. The bed is cut on bar lines with the drop on the biggest reveal and ducked under your voice.

## 4. The mix

```
benefic sound my-video
```

renders the SFX stem and the music bed, masters to **-14 LUFS / -1.5 dBTP** (measured from the written file), writes `conform\cut-mix.mp4`, the stems (`sound\stems\voice|sfx|music.wav`) and `sound-report.md`. In the Studio press **M** to hear the mix live.
