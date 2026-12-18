---
name: export
description: Benefic stage 10 (M11), export. The final MP4 for posting, rendered once from the camera ORIGINALS at the delivery size (the previews are 540p proxies) with the grade, graphics, captions and the -14 LUFS master, verified (probe, full decode, loudness, every cut frame-exact against the approved preview); plus a DaVinci Resolve timeline (FCPXML 1.10 + OTIO, media folder, LUT, SRT) and a one-click import check inside Resolve. Use when the user says "export", "render the final", "make the MP4", "give me the Resolve timeline", "open it in DaVinci", or "next" after review.
---

# Export (M11)

Gate: the review is approved (export still runs if not, and says so). Stale stages are left out and reported: re-run them first.

## 1. Export
```
benefic export <job>                       # 9:16 → shorts (1080×1920), 16:9 → youtube (1920×1080)
benefic export <job> --preset youtube-4k   # shorts | reels | tiktok | vertical-4k | youtube | youtube-4k
  --no-mp4  --no-resolve  --copy-originals (camera files into the Resolve folder)  --no-captions-mov
```
- **Final MP4** `exports/<job>-<preset>.mp4`: every V1 segment re-cut from the camera original at the delivery size (near-lossless parts, cached), then ONE H.264 encode: grade LUT per clip + vignette → split-screen re-framing → graphics (alpha .movs) → captions → the master (AAC 320k). NVENC when it works, else x264 (crf 17).
- **Verified** (`export-report.md`): stream format, length, a full decode, loudness (−14 LUFS, ≤ −1 dBTP), the platform length, and **every cut on the same frame as the approved preview** (+ overall likeness). Fix the cause, never the check.
- **Resolve folder** `exports/<job>-resolve/`: `<job>.fcpxml` (FCPXML 1.10) and `<job>.otio`, `media/` (graphics, captions clip, stems, single SFX), `<job>.cube`, `<job>-captions.srt`, `README.txt` (import steps). Tracks: V1 camera originals (frame-exact, the camera's timecode, rotation/scale like the cut; camera sound muted on A1) · V2+ graphics (alpha) · top: captions (alpha) · A2 final voice · A3 raw mic ranges (muted, to re-pick takes) · each SFX as its own clip at its mix level · music (ducked). Markers: each graphic, the music drop, review notes.
- Not carried into Resolve (README says so): the grade (apply the .cube), the vignette, split-screen re-framing (re-frame V1 there by hand, or use the MP4).
- `engine/test/fcpxml-test.mjs` re-reads the FCPXML with its own parser and checks every clip against the project and the MP4 (the source frame the XML points at must be the frame the MP4 shows at each cut).

## 2. The Resolve round trip (free Resolve: one click)
External scripting is Studio-only, so the check runs inside Resolve:
```
benefic export <job> --resolve-check     # installs "Benefic Check Import" in Resolve's Workspace > Scripts menu
```
Ask the user to open Resolve and click **Workspace > Scripts > Benefic Check Import** (it makes its own project, imports the FCPXML, lists every track, renders the timeline). Then:
```
benefic resolve-check <job>
```
checks: import OK, length/format, every V1 clip on its frame and linked to the originals, graphics on their frames, captions on top, the audio tracks and SFX count, and Resolve's render against the MP4 at every cut.

## Deliver
Tell the user where the MP4 is (and its size), what the checks said, and how to open the Resolve timeline (README). Copying to Downloads is on the C: drive: only if they ask.

### Deliverables (M26): `benefic deliver <job>`
From the finished export + `sound/stems` (never renders the edit again), into `exports/deliver/`:
- `<base>-music.mp4`: the export as it is (copied).
- `<base>-no-music.mp4`: the same picture (copied) + voice and SFX stems mastered to the sound stage's target (-14 LUFS / -1.5 dBTP).
- `<base>-phone.mp4`: H.264 under 30 MB (`--phone-mb N`), 720p when the bitrate is low, re-encoded smaller until it fits.
Checked from the written files: loudness of both masters, same length, phone size, and the music measured in the with-music master but not the other (correlation with the music stem). `--downloads` copies only the phone copy to the Downloads folder (C: on this machine: only when the user asks); `--to <dir>` copies it elsewhere. Report: `deliver-report.md`.

## Social copy (the user's rule, 2026-12-02)
Every export also writes `exports/<job>-<preset>-social.mp4` beside the master: the Instagram/TikTok upload copy (1080x1920 H.264 RF 22, the export's fps made constant, AAC 160k stereo, web optimized; checked in export-report.md). Tell the user both files. Older exports: `benefic social <job>`. Skip only when they say so (`--no-social`).

**Post kit (B13, 2026-12-12):** beside every `-social.mp4` the export also writes `<job>-<preset>-post.md` (caption draft per platform, the suggested cover frame, the posting checklist from docs/POST-KIT.md, brain growth.md §1) and `<job>-<preset>-cover.jpg`. Read the caption draft before telling the user: fill nothing in yourself that is not in the script or transcript (hashtags and CTA stay placeholders unless the script has them). After posting, the user pastes the numbers: `benefic posted <job> --views N --hold3 % --ret50 % --shares N --saves N` proposes one rule change in review/rule-proposals.md; apply it only on their yes, through bake.

## Instagram safe zones (M42)
Every 9:16 export checks what gets uploaded (the `-social.mp4`): `exports/<name>-social-safezone.jpg` shows the app's top bar (220 px), bottom caption + buttons (420 px) and right-hand buttons in red; a caption or on-picture graphic inside one is a FAIL in export-report.md (the export is NEEDS A LOOK). Look at the sheet for text inside full-frame cards and B-roll (not measured). On its own: `benefic safezone <job> [--file …]`. QA runs the same box check.

## Trial reels (M40)
`benefic trial <job> --styles a,b,c` after the cut is approved: three versions `<job>-t1..t3`, one style each (pick three that look clearly different; a look-alike pair gets a CHECK), each starting at the beat map with the parent's cut and audio. Run each with `benefic edit <version> --go` like any edit; each exports with its own social copy and caption. `benefic trial <job>` shows where they are and writes `trial-report.md` once all three are exported. The Films card groups them. When the user says which won, make its style the rule (bake).

## RUBRIC Scripts stage (M34)
An export that PASSes moves the job's RUBRIC script to **Edited** and writes `exports/<job>-caption.txt` (the script's
caption + the hook said) beside the social copy; Mark posted on the Films page moves it to **Posted**. Report both files
and the script's new stage.
