# Exporting, DaVinci Resolve and deliverables

Everything you watch in the Studio is a 540p preview. **Only the export makes the real file**, from the camera originals.

## 1. Export

```
benefic export my-video
benefic export my-video --preset youtube
```

Presets: `shorts`, `reels`, `tiktok`, `vertical-4k`, `youtube`, `youtube-4k`. The export renders the final MP4 once (grade, graphics, captions and the -14 LUFS master in one encode) and verifies it: probe, a full decode, loudness, and every cut frame-exact against the preview. Results in `export-report.md`.

Extra sizes of the same shape every time: `benefic edit my-video --exports shorts,vertical-4k`.

## 2. The files

`projects\my-video\exports\`:

- `my-video-<preset>.mp4`: the video to post.
- `my-video-resolve\`: the DaVinci Resolve folder:
  - `my-video.fcpxml` (FCPXML 1.10) and `my-video.otio`
  - `media\` (graphics, the captions clip, stems, single SFX)
  - `my-video.cube` (the grade as a LUT)
  - `my-video-captions.srt`
  - `README.txt` (the import steps)

## 3. Open it in DaVinci Resolve

1. In Resolve: **File > Import > Timeline**, pick `my-video.fcpxml` (README.txt has the details).
2. The timeline has your camera originals on V1 (frame-exact), graphics and captions above, the voice, SFX and music on their own tracks.
3. Not carried over (the README says so): the grade (apply `my-video.cube` to V1), the vignette, and split-screen re-framing.

Want Benefic to check the import for you (works with free Resolve)?

```
benefic export my-video --resolve-check
```

installs **Workspace > Scripts > Benefic Check Import** in Resolve. Click it in Resolve, then run:

```
benefic resolve-check my-video
```

It checks the import, every clip on its frame, graphics, captions, audio tracks, and Resolve's render against the MP4.

## 4. Deliverables

```
benefic deliver my-video
```

makes, from the finished export and the sound stems, in `exports\deliver\`:

- a **with-music** master,
- a **without-music** master (voice + SFX, -14 LUFS),
- a **phone copy** under 30 MB.

`--downloads` also copies the phone copy to your Downloads folder (that's on C:, so only when you want it), `--to <folder>` copies it elsewhere, `--phone-mb 25` changes the size cap. Results in `deliver-report.md`.
