# Making clips from a long recording

Got a 30-90 minute recording (a coaching call, a podcast, a long talk)? Benefic finds the strongest stand-alone moments and turns each one you pick into its own short video.

## 1. Bring it in

```
benefic new big-call
```

Drop the recording in `inbox\big-call\raw\` (and the mic WAV in `audio\` if you have one), then tell Claude **"find the clips in big-call"**. Claude runs intake and transcription first.

## 2. Claude scores the moments

```
benefic clips big-call --suggest
```

writes every sentence, numbered, to `clips\candidates.md`. Claude reads the whole thing and scores each possible clip on a rubric in `clips\clips.json` (does it stand alone, the hook, the payoff…). Then:

```
benefic clips big-call
```

snaps each clip to whole sentences, ranks them and writes `clips-report.md` with a sheet of thumbnails. The report also has two lists:

- **Needs a yes first**: clips touching something sensitive. They are only made if you say so.
- **Left out (why)**: clips that start mid-thought, refer back to something earlier, or are promos.

Each clip can also have its strongest line moved to the front as the hook (`hookToFront`).

## 3. Pick in the Studio

Open the video in the Studio and go to the **Clips** tab in the side panel. Play each clip, tick the ones you want, and send. Claude then makes them:

```
benefic clips big-call --make C01,C03
```

Each pick becomes a child job (`big-call-c01`, `big-call-c03`): the media is hard-linked (no copy), the cut plan is the clip, and it is set to 9:16.

## 4. The 9:16 crop that follows you

A wide (16:9) recording in a 9:16 job gets an automatic crop:

| Reframe mode | What it does |
|---|---|
| `face` | follows the speaker's face (default) |
| `cursor` | follows the mouse pointer on a screen recording |
| `fit` | fits a slide or screen whole |
| `center` | a fixed centre crop |

Change it with `--reframe face|cursor|center|fit` on `--make`, or in a job's cut plan: `"format": "9:16", "reframe": { "mode": "face" }`.

## 5. Edit each clip

Each child job is a normal video: tell Claude "edit big-call-c01", or several at once (see [Several videos at once](11-several-videos.md)).
