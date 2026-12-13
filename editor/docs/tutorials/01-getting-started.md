# Getting started

Benefic is your own video editor that Claude drives. You drop footage in a folder, Claude runs each step of the edit, and you watch and approve it in the Studio (this app). Everything lives on the Z: drive.

## 1. Check your tools

Open a terminal in the Benefic folder and run:

```
benefic doctor
```

You'll see one line per tool: ✔ ready, · optional, ✖ needs fixing. Each ✖ line has a `fix:` line under it telling you what to do. The ones that matter most: ffmpeg, Python + WhisperX (transcription), the browser (Studio) and free space on Z:.

> `benefic` is a shortcut for `node engine/bin/benefic.mjs` (the `benefic.cmd` file in the folder). Add `--json` to any command for machine-readable output.

## 2. Make a job folder

A "job" is one video. Give it a short name with no spaces:

```
benefic new my-video
```

This makes `inbox\my-video\` with four folders:

| Folder | What goes in it |
|---|---|
| `raw\` | the camera files (A-roll). Loose video files in `inbox\my-video\` count as raw too |
| `audio\` | your separate mic recording (the Audacity WAV) |
| `broll\` | cutaways and pictures |
| `music\` | a music bed, if you want one |

Two optional text files help: `inbox\my-video\vocab.txt` (names and words to spell right, one per line) and `inbox\my-video\script.txt` (your script, so every take of every line can be found).

**Benefic never changes or deletes anything in `inbox\`.** Your originals are safe.

## 3. Your recording setup (Sony + Audacity)

Benefic assumes this setup:

1. **Sony camera**: picture plus camera-mic sound. Copy the clips (`C0001.MP4` and the `C0001M01.XML` sidecar next to it, from the card's `PRIVATE\M4ROOT\CLIP`) into `raw\`.
2. **External mic in Audacity**: voice only. Export a WAV and put it in `audio\`. One long take that spans several camera clips is fine.
3. The **mic is the main sound** (transcription, cut, mix). The camera sound is only used to sync the mic and as a backup where the mic drops out.

Forgot the mic file, or got a better export later? Add it after the cut:

```
benefic add-mic my-video "D:\Audacity\take1.wav"
```

It syncs, re-transcribes from the mic, moves your cut onto the new words, re-renders and verifies. Add `--replace` to swap out a mic file the job already uses.

## 4. Start the edit

Tell Claude **"edit my-video"**. It asks you a few questions once (style, which layers, music, which stages you want to approve), then runs everything. See [Your first video, end to end](02-first-video.md).

## 5. Open the Studio

```
benefic studio
```

opens it at http://127.0.0.1:50300. The rail on the left:

- **Films**: every video as a card with its status ("needs you", "Claude's turn", "rendering", "finished").
- **Now**: what is working, what is waiting for you, renders running.
- **Renders**: the one render queue for every video.
- **Effects**: every effect and look Benefic can do, grouped by where it came from, with previews.
- **Tutorials**: these pages.

Press **?** anywhere for the keyboard shortcuts.
