---
name: audio
description: Benefic stage 4 (M5), audio polish, plus adding the external-mic recording to a job later. Polishes the cut's voice (breaths turned down, rumble, mains hum, room noise, sibilance, gentle compression, presence) to a loudness target and proves it by measuring before and after. Also switches a job that was cut on camera sound over to the Audacity/external mic when the user adds that file afterwards, or swaps in a better export. Use when the user says "polish the audio", "clean up the sound", "fix the hum/noise", "make it louder/consistent", "next" after an approved cut, "I've got the mic audio now", "add my mic recording", "use the Audacity file", or "here's a better export".
---

# Audio polish (M5) + adding the mic later

## Adding the external mic after the fact (or a better export)
```
benefic add-mic <job> "<path to the WAV>"            # first mic file for a job cut on camera sound
benefic add-mic <job> "<path to the WAV>" --replace  # a better export: the old mic file is set aside
```
What it does (and what to report):
1. Links the file into `inbox/<job>/mic/` (hard link on the same drive, else a copy; the original is untouched). `--replace` lists the previous mic file(s) in `project.json` `"excluded"`: they stay in the inbox, just aren't used. Never delete inbox files.
2. Re-runs intake (only the new file is processed) and **syncs** it to each camera clip. If nothing lines up it switches nothing and says so: ask whether it's the right take.
3. Re-transcribes from the mic (better words than the camera mic; dropout stretches get the camera's words).
4. **Moves the cut plan** onto the new transcript (word lists aligned; report the "% of words matched"; anything under ~90% means read `cut-review.md` carefully). Studio trims (exact in/out) are kept as they are.
5. Re-renders the cut with the mic as its voice and verifies it. Camera patches cover any mic dropout/clipping (L3).
Then run the polish (below): adding a mic marks the audio stage stale.

Export from Audacity as **WAV** (File > Export > Export as WAV). The `.aup3` project can sit next to it; it's kept but not read.

## Polish
Gate: the cut must be done (ideally approved).
```
benefic audio <job> --json
```
Options: `--target -16` (LUFS), `--no-denoise`, `--no-hum`, `--no-breaths`, `--no-deess`.
M14 options (ffmpeg filters, all measured in the report):
- **Declip** runs on its own when the raw voice has flat-topped peaks (the report's "Clipped peaks" row: before → after). `--no-declip` turns it off.
- `--enhance`: RNNoise speech denoise (`arnndn`, model `engine/py/models/rnnoise/sh.rnnn`) in place of the FFT denoise. Use it when the room noise changes (fans, traffic, AC switching), not on an already quiet mic (the test showed no gain there).
- `--level`: `speechnorm`, for a voice that drifts louder and quieter across the take. Check the loudness range (LRA) row; on a steady voice it does nothing useful.
- `--declick`: mouth clicks. Off by default because it can soften consonants: listen to `ab-before-after.wav`.
 Defaults live in `presets/default/audio.json`; `profile.json` `"audio"` overrides them (the user's taste: put lasting preferences there).

The stage measures first, then decides:
- **Hum** is notched (50 or 60 Hz + harmonics) only when the fine spectrum shows the mains line; otherwise no notches.
- **Denoise** runs only when the room noise between words is audible (above -70 dBFS). The user's Audacity track is usually noise-reduced already (floor near -100 dBFS), so normally it stays off.
- **Breaths** between words (loud, no pitch) are turned down 10 dB.
- Speech is gained to the target *before* the de-esser/compressor (thresholds follow the measured speech level), pauses are expanded down 10 dB, then the loudness is **measured and corrected in a loop** until within 0.5 LU; a limiter holds the true peak.

## Check before reporting (verify by measuring)
Read `audio-report.md`: loudness on target (±1 LU), true peak under the limit, hum lines gone (if there was hum), speech-to-noise separation still large (40 dB+ is clean). Look at `audio/spectrum-before.png` vs `spectrum-after.png`. If something sounds wrong to the user, `audio/ab-before-after.wav` plays the same three spots raw (level-matched) then polished.

## Report (short)
Before → after loudness, what was found (hum? noise? breaths?) and what was done, PASS/NEEDS A LOOK. Tell the user to watch `conform/cut-polished.mp4` (the Studio's **Rendered** view plays it), then `benefic approve <job> audio`.

## Notes from the user
"Too compressed", "more air", "louder": change the setting in `profile.json` `"audio"` (lasting) and re-run; log it in `docs/01-PLANNING-PROCESS.md`.

## Not built yet
AI voice enhancement (ClearerVoice / DeepFilterNet / RNNoise models) for really bad rooms: planned as `--enhance`. The final mix with music and SFX, and the -14 LUFS master, are M9.
