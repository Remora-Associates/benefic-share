---
name: transcribe
description: Benefic stage 2. Word-timed transcript for every camera clip, taken from the best audio (the external Audacity mic when it's synced, else the camera mic), then a review of the transcript for misheard names and unsure words. Use after intake when the user says "transcribe", "next", "do the transcript", or asks what was said in the footage.
---

# Transcribe (M2)

## Before you run
- Intake must be done for the job (`projects/<job>/PLAN.md`). If not, run intake first.
- **Names (M41 glossary):** the user's names live in `profile.json` (`"vocab"`, `"glossary": {"Term": ["misheard"]}`) and `inbox/<job>/vocab.txt` / `glossary.txt` (theirs, read only). Yours for one job: `benefic glossary <job> --add "Novitckii = Novitski, Novitsky"` (`projects/<job>/glossary.txt`). The terms go to the transcriber; known mishearings are corrected right after it (texts only, word numbers never move) and listed in transcript.md. Ask the user once if the topic suggests names you can't guess.

## Run
```
benefic transcribe <job> --json
```
- Default: WhisperX `large-v3` on the GPU, verbatim (keeps um/uh/restarts, which the rough cut needs to find retakes).
- `--language en` skips auto-detect. `--model large-v3-turbo` is faster. `--device cpu` if the GPU errors.
- Cloud options (M27: opt-in, all off by default): switch one on with `benefic services --on elevenlabs` (or assemblyai) or the Studio Settings page, and the plain `benefic transcribe <job>` uses it; `--engine assemblyai|elevenlabs` forces one for a single run. Keys only from environment variables (never ask for one). No key or a failed call = WhisperX with the reason in the transcribe note; over $0.25 it stops with the estimate: ask the user, then add `--yes-spend`.
- Cached: re-running only redoes sources whose audio or settings changed. `--force` redoes everything.

## Which audio gets transcribed (the user's two-recorder setup)
- Camera clip **synced** to an Audacity/external-mic take: the **mic** is transcribed (once per take, even if it covers many clips), and the words are mapped onto each clip's own timeline using the sync offset (and drift correction).
- Clip not synced but has sound: the camera mic is used (say so; quality is lower).
- No sound and no mic: no transcript (tell the user).

## Review before reporting
1. Read `projects/<job>/transcript.md` end to end.
2. Look for misheard names/terms and words marked `(?)` in `analysis/words/<clip>.words.txt` (confidence < 0.6).
   - A name still wrong: `benefic glossary <job> --add "Right = wrong, wrong"` then `benefic glossary <job> --fix` (no re-transcribe; after the cut it also fixes conform/words.json and tells you to re-run `benefic gfx`). CHECK lines (near misses, a name heard as another number of words) are yours to judge.
3. Sanity check: the transcript should cover the whole clip. Long empty stretches can mean the mic wasn't recording, or the clip is B-roll.

## Report (short)
Per clip: word count, which audio was used, unsure words. Then a 2–3 sentence summary of what the video says.
Next stage: rough cut (M3).

## Outputs
- `analysis/transcripts/<source>.json`: raw transcript per audio source (mic take or camera clip)
- `analysis/words/<clip>.json`: words on the clip's timeline `{i,text,start,end,p,src}` + segments
- `analysis/words/<clip>.words.txt`: numbered words (for word-index plans)
- `analysis/words/<clip>.sentences.txt`: lines split at sentence ends or gaps over 1.2 s (retakes show up as repeated lines)
- `transcript.md`: readable, with timestamps
