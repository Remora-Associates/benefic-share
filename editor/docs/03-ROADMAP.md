# Benefic: Roadmap

This is how the features in `02-FEATURES.md` become one editor. Drop raw footage and audio into an inbox, Claude runs
every step, you watch and review in a browser preview, then export an MP4 and a DaVinci Resolve timeline.

**Decisions so far (2026-11-26):**
- **Formats:** both 9:16 and 16:9.
- **Preview:** our own browser editor.
- **DaVinci edition:** unknown, so the timeline-file export (FCPXML/OTIO, which works on free and Studio) comes first. The Resolve MCP/scripting route is optional later.
- **Platform:** Windows-first.

---

## 1. Target architecture

### 1.1 Benefic is a Claude Code project folder
Following the tutorial: the folder *is* the editor agent.

```
Benefic/
├── CLAUDE.md                 # who the editor agent is, the pipeline, hard rules
├── .claude/skills/           # one skill per step + the orchestrator (project-scoped, not global)
│   ├── benefic-edit/         # orchestrator: runs every stage with gates
│   ├── intake/  transcribe/  rough-cut/  audio-polish/  beat-map/
│   ├── graphics/  captions/  color/  sfx/  music/  review/  export/
│   └── style-sample/         # reference video → preset
├── engine/                   # Node 22 (few dependencies) + Python helpers; ffmpeg throughout
│   ├── bin/benefic.mjs       # one CLI, every command with --json, errors as {error, fix}
│   ├── lib/                  # ingest, stt, cut, conform, timeline, render, export
│   └── py/                   # whisperx, matte (RVM), audio enhance, beats
├── studio/                   # the browser editor (served on 127.0.0.1)
├── presets/<style>/          # taste: tokens, rules, caption looks, sfx roles, grade, export settings
├── assets/                   # sfx/ (Digital Empire pack + synthesized), music/, luts/, fonts/
├── profile.json              # brand, colours, fonts, transcriber, folders (pack profile model)
├── inbox/                    # DROP ZONE
│   └── <job-name>/raw/  audio/  broll/  music/
├── projects/<job-name>/      # one per job (motus layout)
│   ├── PLAN.md               # stage gates: todo | skipped | approved (Club)
│   ├── analysis/  plan/  conform/  graphics/  audio/  review/  renders/  exports/
│   └── timeline.json         # THE single source of truth
└── docs/                     # these documents
```

### 1.2 The canonical `timeline.json`
The one model that preview, MP4 render and DaVinci export all read. OTIO-like, with a rational frame rate, anchored to words.

| Track | Contents | Source of idea |
|---|---|---|
| V1 A-roll | kept ranges of original media (source in/out frames) | motus `timeline.json` map, pack `edl.json` |
| V2 B-roll | clips with in/out and transform | rubric V2 overlays, pack B-roll library |
| V3 GFX | one alpha `.mov` per graphic, with its word anchor | Tutorial, Club storyboard |
| V4 CAPS | caption events (word-timed) + rendered alpha layer | Video-FX / Snipp / pack captions |
| A1 voice | voice with polish chain | motus voice.wav |
| A2 SFX | cues `{time, role, file, gain}` | Club `sfx_cues.json` |
| A3 music | bed with duck envelope + drop offset | Club `mix_music.py` |

- Plans (beats, graphics, captions, SFX) reference **word indexes**, not seconds. A re-cut re-times them automatically, as in motus and the Club. A changed cut marks later stages "needs re-time" in `PLAN.md`.
- Every graphic and caption has a **stable id** (pack `review_events.json`), so a note maps to exactly one item.

### 1.3 Recording & asset storage (the user's two-recorder setup)

**The setup:** every shoot produces **two "rolls" of the same moment.**
- **Sony camera:** picture + camera-mic sound, as XAVC MP4 (`C0001.MP4`) + an XML sidecar (`C0001M01.XML`, holding timecode, start time and camera model), on the card under `PRIVATE\M4ROOT\CLIP\`.
- **External mic recorded in Audacity:** voice only, as an exported WAV (+ the `.aup3` project). Often one long take that spans several camera clips (the camera stops and starts, Audacity keeps rolling), usually at 44.1 or 48 kHz with its own clock, so it can drift.

**Audio roles (built into every stage):**
| Role | Source | Used for |
|---|---|---|
| **primary** | external mic (Audacity) | transcription, cut decisions, the final voice mix |
| **scratch** | Sony camera mic | sync reference (lining up the mic take), backup |
| **backup** | camera mic, automatically | swapped in for any stretch where the mic is missing, clipped or drops out (flagged in review) |

**Storage layout:**
```
inbox/<job>/                      DROP ZONE: what you just recorded (never modified)
  camera/   (or raw/)             Sony clips; the card's whole PRIVATE\M4ROOT\CLIP folder can be dropped as-is
  mic/      (or audio/)           Audacity WAV exports (+ .aup3 projects, kept but not decoded)
  broll/  music/

library/                          LONG-TERM STORE (on Z:; path configurable, never C:)
  2026/2026-11-27_<shoot-name>/
    camera/        originals, original names (C0001.MP4 + C0001M01.XML), never renamed
    mic/           Audacity exports + .aup3
    broll/  music/  other/
    shoot.json     manifest: every file + checksum, device, role, recorded time,
                   camera↔mic pairs (offset, drift, which audio is primary), notes,
                   which projects used it

projects/<job>/                   WORK: analysis, proxies, plans, renders (all regenerable from library + plan)
```

**Rules:**
0. **Everything on Z:, nothing on C:** (user decision 2026-11-27; C: is nearly full). Inbox, library, projects, temp, caches and AI models all live on Z:. The engine enforces this for every process it starts.
1. **Originals are sacred:** never renamed, re-encoded or deleted automatically. Friendly names live in `shoot.json`.
2. **Device profiles** in `profile.json` (`devices`) teach intake what each recorder produces, e.g.
   `sony: {match: C####.MP4 + M01.XML, role: camera, audio: scratch}` and `audacity: {match: *.wav|*.aup3, role: mic, audio: primary}`.
   Files are recognised by pattern even if dropped in the wrong folder.
3. **One mic take ↔ many camera clips** is the normal case (already handled by M1 sync + drift measurement).
4. **Archive on approval:** `benefic archive <job>` copies the inbox into a library shoot, verifies checksums, writes `shoot.json`, re-points the project at the library, and only then *offers* to clear the inbox.
5. **Caches are disposable:** proxies, WAVs, sheets and peaks can be deleted and rebuilt; plans, notes and `shoot.json` are kept.
6. Later shoots can be re-opened from the library (`benefic intake --from-library <shoot>`), and B-roll in the library is searchable (M6/M12).

**Where it lands in the milestones** (the "L" track runs alongside):
| Step | With | What |
|---|---|---|
| L1 ✅ | M1 | sync camera clips to a separate mic take, drift measurement, ordering by mic offset |
| L2 ✅ | M2 | audio roles: transcribe the **mic** (primary) once per take, map words onto each camera clip via sync (+ drift); camera-mic fallback; `camera/` and `mic/` folders; Sony card folders (THMBNL/SUB skipped), `.xml`/`.aup3` kept as sidecars |
| L3 ✅ | M3 | backup audio: mic dropouts/no-mic/clipping detected and patched with level-matched camera audio; dropout words transcribed from the camera; mic-silent stretches reported |
| L4 | after M3 | device profiles + Sony XML sidecar reading (timecode, real start time, model); `library/` + `benefic archive` with checksum verify + `shoot.json` |
| L5 (part) | M4 | Studio plays and draws the primary (mic) audio; both rolls side by side + per-stretch switch still to do |
| L5b ✅ | M5 | `add-mic`: the mic recording can join a job after the cut (sync, re-transcribe, plan re-anchored); `--replace` swaps in a better export |
| L6 | M9/M11 | final mix uses primary + any backup patches; Resolve export puts mic and camera audio on separate tracks (camera muted) so you can re-pick in Resolve |
| L7 | M12 | library browser/search across shoots (B-roll reuse, past takes) |

### 1.4 Key principles
1. **One job at a time, each with a checkpoint** (PDF). Claude never edits past an unapproved gate.
2. **Plan first, approve, then build** (beat map → stills → graphics).
3. **Opus plans, Sonnet builds** for graphics (PDF).
4. **One file per graphic.** A revision re-renders only what changed (Tutorial, Videohub partial renders).
5. **Preview = render.** The same code path draws both (motus `seek(t)`, Snipp shared effects).
6. **Every note becomes a rule.** "Bake it in" rewrites the skill or preset rule rather than stacking a new one (Club, rubric Teach, Tutorial).
7. **Never modify source media.** Never hard-delete.
8. **Verify by measuring, not by trusting the script:** re-transcribe the cut, re-measure loudness, check 10 fps frames.

---

## 2. Milestones

Each milestone lists its goal, features, what to reuse, outputs, and a **done-when** test. Paths refer to the source index in `02-FEATURES.md`.

### M0 Foundations: 🟡 partly done (2026-11-26, the parts M1 needed)
**Goal:** the folder skeleton works on Windows, and the agent knows who it is.
- [x] Folder skeleton (engine/, inbox/, projects/, .claude/skills/), `CLAUDE.md`, project-scoped `intake` skill
- [x] `benefic doctor`: Node, ffmpeg/ffprobe + filters, NVENC (with the exact reason it fails), font, Python, WhisperX, yt-dlp, GPU. Each failure prints its fix and which milestone needs it. *Still to add: a face-model check (M7).*
- [ ] `profile.json` + setup interview (one question at a time; keys never pasted in chat) *(2026-12-11 check: `profile.json`
  exists since 2026-12-03 with `audio`, `sound`, `brand` settings, "written from the user's notes"; no record of the setup
  interview being run for it, so left open.)*
- [x] `presets/default/` skeleton *(exists, checked 2026-12-11)*
- [x] Windows hardening: paths with spaces (no shell, args arrays), hidden consoles, atomic writes with rename retries

**Reuse:** motus `engine/lib/doctor`, Video-FX `fx.mjs doctor`, pack `creator-setup\setup\` (profile, `apply_profile.py`, interview).
**Done when:** `benefic doctor` is all green on this PC and `profile.json` is filled in.

### M1 Intake: ✅ done (2026-11-26)
**Goal:** drop anything into `inbox/<job>/` and get a ready project.
- [x] Trigger: `benefic intake <job>` / tell Claude "intake <job>" (`.claude/skills/intake`). *Folder watcher: later.*
- [x] Probe every file (`engine/lib/probe.mjs`); warn on **VFR** (with the exact CFR ffmpeg fix), **HDR**, rotation, alpha, no audio, clipping, very quiet audio
- [x] Roles from folders (raw/audio/broll/music + aliases) or file type; clip order by recorder offset → camera creation time → filename
- [x] **Separate audio → picture sync** (`engine/lib/sync.mjs`): FFT cross-correlation of floor-flattened log-energy envelopes, Pearson + runner-up margin confidence, sub-sample refinement, **drift measurement** (early vs late segment)
- [x] Proxies (540p CFR, keyframe every 15 frames, HDR tone-mapped; NVENC with x264 fallback), filmstrip sprites, waveform peaks (100/s), 48 kHz mono analysis WAVs
- [x] Contact sheets with burnt-in source time and white gaps between tiles
- [x] Sources never modified; content fingerprints (size + first/last MiB sha1) drive caching, so a re-run takes under a second
- [x] Outputs: `analysis/media.json`, `sync.json`, `intake-report.md`, `project.json` + generated `PLAN.md` gates

**Test results:**
- Synthetic fixture (`engine/test/make-fixture.mjs`): offsets 12.0003 s / 41.2518 s against expected 12.000 / 41.250; VFR and no-audio flagged; text file skipped.
- `engine/test/sync-test.mjs`: unrelated audio rejected; 100 ppm drift measured as 123 ppm.
- Real 23-min talking head: synced at 0.0004 s and 2:00.5004 (expected 0 / 2:00.500), 0 ms drift over 18 min, 49 s total on CPU.

**Known follow-ups:**
- The NVIDIA driver (546) is too old for ffmpeg 9's NVENC (needs 610+). Update it for GPU proxies.
- Multi-recorder per clip (e.g. two lavs) currently picks the best single match.
- Multicam angle-to-angle sync works via a shared recorder; direct camera↔camera sync is not done yet.

**Reuse:** motus `ingest.mjs` (48 kHz audio, sheets), pack `01_prep.py` (VFR/HDR), rubric `make-project.mjs` (proxy, filmstrip, peaks), Videohub `scan.js`, rubric `fitKmapToSound` (correlation idea).
**Done when:** a folder with 2 camera clips + 1 separate WAV becomes a project with synced proxies and sheets.

### M2 Transcription: ✅ done (2026-11-27)
**Goal:** accurate word-timed transcripts, whatever the engine, **taken from the best audio** (the external mic, see 1.3).
- [x] One entry point `benefic transcribe <job>` (`engine/lib/stt.mjs`), one word shape `{i,text,start,end,p}`
- [x] Engines: **WhisperX large-v3 on the RTX 3070 (default, free)** via `engine/py/transcribe.py`; AssemblyAI (verbatim + disfluencies + keyterms) and ElevenLabs Scribe v2→v1 (keyterms) when keys are set. *The cloud engines are written but untested (no keys yet).*
- [x] Verbatim prompt keeps um/uh/restarts (needed for retakes); `vocab.txt` per job + `profile.json` vocab; unplaced words interpolated
- [x] `snapWordsToSpeech` (edges pulled out of silence of 150 ms or more); low-confidence words flagged `(?)`
- [x] Per clip: `analysis/words/<clip>.json`, `.words.txt` (numbered), `.sentences.txt` (breaks at gaps over 1.2 s); `transcript.md`; cached by content + settings
- [ ] *Later:* the `fixes` map applied by word index (comes with M3's plan format); speaker labels

**Test results:**
- Real external mic vs ElevenLabs reference: **95.3% word agreement, median start difference 12 ms, 88% within 30 ms, 99% within 60 ms**.
- 90 s of audio transcribed in 19.5 s on the GPU (model load included); a cached re-run takes 0.1 s.
- The camera-mic fallback works, but gets fewer words than the mic (262 vs 295), which confirms the mic should be primary.

**Machine-specific pins (Ryzen 7 5800H / Zen3):** `ctranslate2==4.6.0` and `onnxruntime==1.20.1`, because the newer builds crash. See `engine/py/requirements-pins.txt`. `benefic doctor` checks for this.

**Reuse:** pack `stt.py`, rubric `transcribe.mjs`, motus `transcribe.py` + `snapWordsToSpeech`, Video-FX `fixes`.
**Done when:** word edges are within ±30 ms of the audio on a test clip, and names are spelled right with vocab.

### M3 Rough cut: ✅ done (2026-11-27)
**Goal:** a clean cut with no clipped words and no retakes left in, with a reason for every cut.
- [x] `benefic cut <job> --suggest` (`engine/lib/detect.mjs`): lines (sentence ends, cut-off words, long pauses), **retakes** (same opening 4/5 words, or 80% of the words said again, within 25 lines / 120 s; chains so the last clean take wins), false starts (cut-off words, unfinished fragments), asides/slates/swearing, fillers, stutters, doubled words, in-line restarts → `plan/cut-candidates.md` + a draft `plan/cut-plan.json`
- [x] Claude edits the plan (word-index segments in play order, `drop`, `why`, `cuts`, `audio`, per-clip `rotate`); `.claude/skills/cut`
- [x] **Hidden false starts:** uncovered voiced bursts (loud + pitched sound no word covers), flagged and cut out of keeps
- [x] Edge snapping (`engine/lib/cut.mjs`): onset/offset walked on 10 ms energy (quiet = floor + 14 dB, but never more than 40 dB under speech, for noise-gated mics), 0.08 s / 0.12 s air, energy-trough cuts in connected speech, frame snap; pauses over 0.5 s cut out
- [x] `cut-review.md`: KEEP/cut rows with reasons, KEPT TEXT, CHECK lines (edges inside words, unreliable word timings, retakes left in, fillers/bursts kept)
- [x] Conform: frame-exact parts from proxies (or `--full` originals), cached per segment; voice built sample-exact in JS with 8 ms fades; `timeline.json` (V1, A1 mic, A1cam muted scratch, backup patches, joins); retimed `conform/words.json`
- [x] **Verify:** WhisperX re-transcribes the cut (1 s lead-in), LCS diff → MISSING / EXTRA / CHANGED / REPLACED / REPEAT, classified by distance to a join; 3+ missing words get a second listen; edge CHECKs cross-checked (✔/✖)
- [x] **A/V sync check** (the lip-sync measure for this setup): mic vs camera audio, which is locked to the picture, in 20 s windows
- [x] Jump-cut size per join (32×18 frame difference) + `conform/joins.jpg` (before/after every join)
- [x] **L3:** mic health = dropout (digital silence), no-mic, clipping (patched with level-matched camera audio, 10 ms crossfades), mic-silent (gate level while the camera hears voice: report only). Transcription fills dropout words from the camera mic.
- [~] Pickup swap: the plan format supports it (segments from any clip, in any order); not yet tested on a real pickup recording
- [ ] *Later:* mouth-based lip sync (needs face tracking, M7); breath removal belongs with M5

**Test results (4 takes, all verify PASS):**

| Take | What it tests | Result |
|---|---|---|
| `_test-raw` (23-min real Sony + Audacity raw, intro retaken 12×) | detectors + editor review on real retakes | 266 lines → 29 segments, 1:47 kept; verify 98.8% agreement, 0 clipped, 0 retakes; A/V sync worst 4 ms; 0 false mic alarms on a noise-gated mic |
| `_test-sample` (rubric sample, camera only) | camera-audio path, `--full` | draft plan matched the human cut (recall 100%, precision 99%); verify 100% |
| `_test-l3` (real take with 2 s mic dropout + clipping added) | L3 | dropout + clipping found (`engine/test/l3-test.mjs`), dropout words filled from the camera, both patched; verify 100% |
| `_test-speech` (already-clean 90 s cut) | no false positives | 0 lines dropped; verify 99.7% |

Comparison with the human cut of `_test-raw` (`engine/test/compare-cut.mjs`): the remaining differences are editorial (which of two good takes to keep); the detectors also caught a repeated sentence the human cut left in.
**Found along the way:** the raw 4K Guess Less take was shot with the camera sideways and has no rotation metadata, so footage can arrive on its side. Only the join sheet showed it; the skill now says to check.
**Known limits:** a word right at the edge of a mic dropout can be lost if neither the mic nor the camera transcript caught it (verify flags it as EXTRA at a join). WhisperX squeezes some word timings (under 45 ms); the edge reach allows for it, and the review warns.

**Reuse:** rubric `skills/cut/scripts/cut.mjs`, pack `business-short-form-reels\scripts\02_cut.py`, `03_verify_cut.py`, `cut/04_verify.py`, `cut_times.py`; Club `cut-my-video\scripts\make_cutlist.py`, `measure_sync.py`, `apply_pickup.py`; motus `conform.mjs`; Snipp ideas (`repeats.ts`, `fillers.ts`).
**Done when:** on 3 test takes, the verify pass reports no clipped words and no retakes left in, and the cut reads cleanly.

### M4 Studio v1 (the visual preview): ✅ done (2026-11-27)
**Goal:** see and adjust the cut in a browser, and talk to Claude from it.
- [x] Local server `engine/studio/server.mjs` (127.0.0.1, Host check, `x-benefic` CSRF header on writes, Range requests, SSE events, 6 h idle exit); `benefic studio [job]` (reuses a running server)
- [x] Lanes: VIDEO (filmstrip, rotated per clip) / B-ROLL / GFX / CAPS (empty until M6-M7) / WORDS / VOICE (primary-audio waveform, scaled to the clip's level) / MUSIC / SFX / CUTS (coloured by jump size) / NOTES; only the visible part is drawn
- [x] **Play the edit without rendering:** two proxy players take turns at every join; the proxies carry the **Audacity mic** placed on the clip's clock (`proxies/<clip>.voice.mp4`), so the preview sounds like the cut. "Rendered" plays `conform/cut.mp4`
- [x] Drag edges to trim/restore (the monitor shows the source frame at the edge), split (S), remove (Delete), undo, revert; **Apply & render** writes exact `in`/`out` segments into the plan (old plan kept in `plan/history/`) and re-renders (incremental)
- [x] Script panel (click a word to seek; unsure words marked), J/K/L, frame steps, HH:MM:SS:FF timecode, safe zones for 9:16 and 16:9
- [x] Notes: draw on the frame or pin, I/O range; the server cuts a **full-quality frame from the original** (rotation applied) with the drawing on top, plus a **close-up** of the drawn area, and adds the words being said and the source clip/second/word
- [x] Approvals: Approve on the latest finished stage (writes `project.json` + `PLAN.md`), sent to Claude
- [x] **Claude channel (MCP, no dependencies):** `engine/studio/mcp.mjs` via `.mcp.json`: `studio_wait` (540 s long-poll inbox, each item once), `studio_notes`, `studio_note_update` (status + reply shown in the Studio), `studio_ask` (click-to-answer with picture options), `studio_open`, `studio_refresh`; "Claude listening" indicator; **Copy comments** fallback
- [x] Version history (`review/versions.json`, "v4" in the top bar, why each version was made); outside renders reload the Studio by themselves
- [ ] *Later:* `plan` scene cards (with M6), compare/wipe between versions (M10), both rolls side by side + per-stretch audio switch (L5), drawing on a range

**Test (`engine/test/studio-ui-test.mjs`: real UI in headless Edge over the DevTools protocol + the real MCP server as Claude): 12/12 PASS.**
Loads the 23-min `_test-raw` job; live playback crosses a join; a real mouse drag trims a segment end by 0.50 s; a drawn note saves with a frame and close-up from the 4K original; `studio_wait` returns it (text, words, picture paths); Apply & render makes v3; "Claude" edits the plan, re-renders, and answers the note; the Studio reloads v4 by itself and shows the note FIXED with the replies; no console errors. `studio_ask` round trip tested separately.
**Problems found by the test:** a frozen page (zoom 0 → endless ruler loop), CSS overriding `hidden` (an invisible dialog blocked the mouse), a corrupt voice proxy from two simultaneous builds (now one build at a time, unique temp names), Chromium refusing a negative first AAC timestamp (now zeroed), and a race where an older reload overwrote a newer note status.

**Reuse:** rubric `app/editor-timeline.js` (`buildPlan`, `buildKmap`), `shim.js`; motus `engine/studio/` + `lib/server.mjs` + job queue; Videohub `server/channel.js`, `tools.js`, `notes.js`, `ui/review/transport.js`, compare modes.
**Done when:** you trim a cut and leave a drawn note in the browser, Claude receives it via `wait` without copy/paste, applies it, and the Studio shows the new version.

> **Option:** M11's DaVinci export only needs M3's timeline. If finishing in Resolve matters more than the
> custom preview at first, build M11 right after M3 or M4.

### M5 Audio polish: ✅ done (2026-11-27)
**Goal:** a clean, consistent voice at a loudness target, proven by measuring; and the external mic can be added to a job afterwards.
- [x] `benefic audio <job>` (`engine/lib/polish.mjs`) on the cut's voice track (mic + L3 camera patches): measure → breaths down 10 dB (loud + unpitched between words) → high-pass 80 Hz → hum notches (only when the 0.73 Hz-resolution spectrum shows a 50/60 Hz mains line) → FFT denoise (only when room noise is above -70 dBFS) → gain to target → expander on pauses (-10 dB) → de-esser → 3:1 compressor on peaks (threshold from the measured speech level) → presence +2 dB → **closed-loop loudness** (render, measure, correct until within 0.5 LU) → true-peak limiter
- [x] Verify by measuring: integrated loudness, true peak, LRA, room noise, speech level, hum lines before/after → `audio-report.md` PASS/NEEDS A LOOK; spectrograms before/after; a level-matched A/B clip
- [x] `conform/cut-polished.mp4` (Studio "Rendered" plays it when newer than the cut); `timeline.json` `audio` block; a re-cut marks audio stale
- [x] Settings: `presets/default/audio.json` → `profile.json` `"audio"` → command line
- [x] **`benefic add-mic <job> <wav> [--replace]`** (`engine/lib/addmic.mjs`): link into `inbox/<job>/mic/`, incremental intake + sync, re-transcribe from the mic, **re-anchor the word-index cut plan** onto the new transcript (word-list alignment, edges re-snapped on the mic), re-render + verify; `--replace` sets older mic exports aside via `project.json` `"excluded"` (never deleted)
- [ ] *Later:* AI enhance (ClearerVoice / DeepFilterNet / RNNoise) as `--enhance` for bad rooms; per-stretch EQ matching of camera patches to the mic

**Test results:**

| Take | Before | After | Notes |
|---|---|---|---|
| `_test-raw` (real Audacity mic, noise-reduced, very quiet) | -44.0 LUFS | **-16.1 LUFS**, TP -1.4 | closed loop: -22.6 → -16.8 → -16.1; no denoise (floor -94 dBFS); separation 47 dB |
| `_test-hum` (real take + 50 Hz hum and harmonics) | -18.3 LUFS, 50 Hz line +16.6 dB | **-16.5 LUFS**, line -0.3 dB (gone) | hum notched only here; no false hum on the other 3 takes |
| `_test-speech` / `_test-sample` | -18.3 / -20.4 | **-16.4 / -16.0** | breaths turned down on the real voice (2-5 per clip) |
| `_test-addmic` (cut on camera sound, then mic added) | camera transcript, A1 = camera | mic synced 10.004 s, **98% of plan words matched**, A1 = mic, dropout + clipping patched, verify PASS | then `--replace` with the clean export: 100% matched, damaged file set aside, verify PASS, polish PASS |

**Problems found by testing:** single-pass loudnorm stopped 1.6 LU short on the quiet mic (→ closed loop); a fixed compressor threshold squashed the speech and lifted the pauses (→ thresholds from the measured speech level + expander); hum measured in "quiet parts" was fooled by the voice's own 100-150 Hz fundamental in a tight cut (→ fine-resolution line detection over the whole track); `--replace` was parsed as a value flag.

**Reuse:** Tutorial; Snipp ideas (`audio/clean.ts`, `loudness.ts`); pack `coaching-call-clips\scripts\05_loudness.py`, `louder.py`.
**Done when:** the voice hits target LUFS, with no audible hum, clipping or pumping.

### M6 Beat map & scene plan: ✅ done (2026-11-27)
**Goal:** decide what appears on screen and when, approved before anything is built.
- [x] `benefic plan <job> --suggest` (`engine/lib/beatmap.mjs`): the cut's words numbered by sentence + candidates (spoken counts, ordinals, names/brands, numbers/%, B-roll filename matches) → `plan/beatmap-words.md`; all-face draft
- [x] Word-number beat map (face / overlay / fullscreen / **broll** + kind, anchor, items, count, A/B/C `options` with `pick`, `why`); **validator** = port of the Club's `validate.py` (coverage, filler anchors, item spacing, spoken count = items, durations, no back-to-back, clean gap, bare stretch, graphics/min, share of runtime, share of sentences) + layouts per format + options + B-roll exists; ceilings in `presets/default/beatmap.json` (user-owned)
- [x] Format-aware layouts: 9:16 overlay top/center/lower, split/full; 16:9 float/panel, split/full
- [x] Music beat grid (`engine/lib/musicbeats.mjs`, port of MGAE `beats.mjs`): BPM, downbeats, bars, drops, confidence; `music.snap` starts graphics on the nearest beat (±0.15 s)
- [x] **Re-base**: anchors are stored as cut word numbers but remembered as source words; when the cut changes, the plan follows its words automatically (words put back go to the neighbouring face beat)
- [x] **Storyboard stills over real frames** (full-quality source frame 0.6 s after the anchor, graphic mocked in its layout per option, words underneath) + contact sheet with white gaps → `plan/storyboard.jpg`
- [x] Studio: **Plan tab** (card per graphic beat, click a still to pick an option, note on a beat, PASS/FAIL), GFX and B-ROLL lanes, MUSIC lane beat grid; picks/notes/approval reach Claude via `studio_wait`; approve = the gate for M7
- [ ] *Later:* B-roll semantic search + library (L7/M12), face-safe placement check (needs face tracking, M7)

**Test results:**
- `_test-raw` (1:47, 9:16): Claude's plan of 9 graphic beats (hook word, campaign tag, name tag, "two products" count, "two things" list, brand, stat, A/B-test diagram, CTA); the validator caught 2 real mistakes in the first draft (an item before its anchor, a 15.4 s bare stretch); PASS: 9 graphics (ceiling 11), 29% on screen; 13 storyboard stills. The stills showed option A of the hook sitting over the face, which is the point of the gate.
- Music: a 120 BPM test track → 120.0 BPM, downbeat 0 s, confidence 99; graphics snapped to beats.
- **Re-base** (`engine/test/rebase-test.mjs`, 4/4): a sentence cut out → all 9 graphics still on the same words, plan PASS; put back → plan identical to the start.
- **Studio Plan tab** (`engine/test/studio-plan-test.mjs`, real browser + MCP, 10/10): pick option B → Claude gets it, plan saved and redrawn; beat note → Claude gets it; Approve → Claude gets it, `project.json` approved; no console errors.
**Problems found by testing:** `%` in a still's text broke ffmpeg drawtext (expansion now off); the beat grid started on beat 2 (now extended back to 0); re-base gave restored words to a graphic beat (now to the face beat); adding a music file marked the transcript stale (now only when the voice could have changed).

**Reuse:** Club `beat-map\scripts\` (`beatrules.py`, `validate.py`, `resolve.py`, `timeline.py`); MGAE `scripts/beats.mjs`; motus `edit.json` + `validateEdit`; pack `educational-youtube-editor` decision engine, `personal-broll-library`; Snipp `broll.ts` idea.
**Done when:** the plan validates and the stills are approved in Studio.

### M7 Graphics & captions: ✅ done (2026-11-27)
**Goal:** premium graphics and captions as separate alpha layers.
- [x] `benefic gfx <job> --suggest` (`engine/lib/gfx.mjs`): a template per graphic beat of the **approved** beat map (kind + picked option) → `gfx/gfx.json` (Claude edits: template, variant, title/eyebrow/sub, item text, skip) + `gfx/briefs.md`
- [x] **Own renderer, preview = render:** one page (`engine/gfx/page.html` + `runtime.js` + `templates.js` + `gfx.css`) draws every graphic and the captions as a pure function of time (`MG.seek(t)`); headless Edge over CDP screenshots it frame by frame (`engine/lib/cdp.mjs`, each worker its own window so none is throttled); the Studio overlays the same page on the monitor. *HyperFrames not needed: zero dependencies, same idea.*
- [x] Templates: `word` (hero word; price-tag variant), `tag` (label/name pill), `cards` (count/list, items land on their words), `brand`, `stat`, `steps` (diagram with a line that draws to each step), `cta`; **custom templates** per beat (`gfx/custom/<id>.js`, same API) for bespoke graphics (Claude or a builder subagent)
- [x] Design tokens `presets/default/design.json` (colours, fonts in `assets/fonts/`: Inter + Instrument Serif, card/field/grain CSS, captions) → `profile.json` `"design"`
- [x] **Face boxes** (`engine/py/faces.py`: YuNet 230 KB ONNX on the existing onnxruntime, every 0.5 s, cached) → **face-safe placement**: each overlay is measured and moved off the face inside the platform safe area (shrunk to at most 0.55× if needed); **split-screen** graphics re-frame the face into the other half (render and Studio use the same crop)
- [x] **check-page** (measured in the browser at each graphic's hold time): covers the face / can't fit, off the frame, outside the safe area, text under 30 px at 1080, off-token colours/fonts (computed styles; custom scripts also scanned), numbers not said in the beat, captions covering a graphic's text; warnings for moves, small text, unspoken names, reading time, hidden captions
- [x] **One ProRes 4444 alpha `.mov` per graphic**, re-rendered only when its hash (graphic + design + templates + custom script) changes; 3 render workers
- [x] **Caption engine** (`engine/lib/captions.mjs`): phrases (sentence ends, pauses ≥ 0.38 s, 16 chars × 2 lines in 9:16 / 30 × 2 in 16:9, 2.6 s max, no lonely last word), emphasis (numbers, words named in graphics, proper nouns, user list; 1 per phrase), looks `pop` / `karaoke` / `clean`, unspoken words hold their place, placed under the chin / elsewhere clear of the face and graphics / just above the seam in split screens / hidden under full-screen graphics; rendered as distinct caption states only (PNG + ffconcat); `gfx/captions.srt`
- [x] Composite `conform/cut-gfx.mp4` (graphics at their times, split re-framing, captions) + `gfx/sheet.jpg` (each graphic over its real frame) + `gfx-review.md`; stage `graphics`
- [x] Studio: live overlay (G toggles), split re-framing on the monitor, CAPS lane, "Rendered" plays `cut-gfx.mp4`
- [ ] *Later:* Windows matte (RVM) for behind-the-head layers; finishing looks (grain, scan lines, glow, CA, lens) → with M8; porting favourite effects from Video-FX / Club / pack (the user picks); B-roll treatment rendering (needs M12 search; beats with `broll` are skipped for now); 16:9 tested only by construction

**Test results (`_test-raw`, 9:16, 1:47, 9 graphic beats):**
- Faces found in 213/213 samples (6 s); the box matched the face on the frame.
- First check failed B09 (a 2-card list in the centre covering the face) and flagged too-small text; fixed in the gfx plan (`"count": false`) and templates, then **PASS**. A planted defect (no caption room in split panels) was caught: 7 FAILs, "caption covers … in B07".
- Full build: 9 graphics (737 frames) + captions (1,241 distinct states of 2,667 frames) + composite in about 2.5 min on CPU; ProRes 4444 movs 4–140 MB each.
- **Partial rebuild:** changing B13's text re-rendered only B13 (7 s); the other 8 movs were byte-identical; composite redone (45 s total).
- Composite checked frame by frame: graphics on their words, faces clear, split beats re-framed, captions under the chin with emphasis.
- Regression: Studio UI 12/12 (M4) and Plan tab 10/10 (M6) still pass; after the M4 test re-cut the job, `benefic gfx` refused (beat map stale) until the plan was re-timed and approved, then reused all 9 graphics + captions.
- **Bug found (from M4):** the Studio's file server never closed a file when the browser aborted a video request, so Windows kept `cut-gfx.mp4` locked and the next composite could not replace it. Now `stream.pipeline` + rename retries; rebuilding right after a Studio session works.
- Studio test `engine/test/studio-gfx-test.mjs`: **11/11 PASS** (the graphics page loads in the monitor, a graphic shows inside its beat and not before, a split beat re-frames the face, G hides/shows, the CAPS lane draws, a caption is drawn, Rendered plays `cut-gfx.mp4` with no live overlay, no console errors).

**Reuse:** Club `storyboard-and-graphics` (design-system tokens, check-page idea, one alpha .mov per beat), motus (pure `seek(t)` runtime, CDP renderer, preview = render), Video-FX captions (phrase builder, emphasis, looks), pack `fitted-stacked-captions` (layout hold), YuNet (OpenCV zoo).
**Done when:** graphics and captions render and overlay correctly in Studio and the MP4, and fixing one graphic does not re-render the others. ✅

### M8 Colour grade: ✅ done (2026-11-27)
**Goal:** a consistent look from a preset.
- [x] **One maths core** (`engine/gfx/lut-core.js`, used unchanged by Node and the browser): per-clip balance → temperature/tint → contrast → look × intensity → saturation, evaluated into **one 33³ 3D LUT**
- [x] Looks: built-in `clean`, `warm-film`, `teal-orange`, `autumn`, `moody`, `mono` (no LUT files existed on the PC), plus any `.cube` dropped in `assets/luts/`
- [x] `benefic grade <job> --suggest` (`engine/lib/grade.mjs`): **per-clip balance** measured from the footage the cut uses (white balance from near-neutral pixels only, never skin; exposure lift capped by highlight headroom) + every look on three real frames → `grade/looks.jpg`
- [x] `benefic grade <job>`: `conform/cut-graded.mp4` via ffmpeg `lut3d` (trilinear, as WebGL) + vignette mask; BT.709 stated on decode/encode with accurate rounding (an all-neutral grade measures equal before/after); the graphics composite is redone on top (graphics reused)
- [x] **Measured before/after** (`grade-report.md`): brightness, saturation, clipped highlights, crushed blacks, **skin hue at the face centre**; NEEDS A LOOK on clipping/crush increases or a skin-hue shift
- [x] **Studio:** the same LUT live in WebGL over the edit (per clip), vignette with the same formula, **C** = before/after, a **Grade tab** (looks + sliders change the picture at once; **Save & render** writes `grade.json`, renders, and tells Claude through `studio_wait`)
- [x] Resolve: `grade/<job>.cube` (the whole grade as a LUT; M11 will attach it)
- [ ] *Later:* shot matching between cameras beyond balance; secondaries (skin isolation); film grain / glow / halation finishing (the vignette is in)

**Test results (`_test-raw`):**
- Identity grade: brightness 70.1 → 70.2 after fixing ffmpeg's RGB→YUV rounding bias (it was −1.3 on every channel).
- First auto balance was grey-world: it hit its limit and stripped the warmth from the skin (saturation 19.5 → 15.9). Replaced by neutral-pixel balance (only 2.3% of this picture is neutral → no correction), saturation 19.5 → 21.8.
- The report caught the exposure lift clipping the silver wallpaper (1.7% → 2.33%); the lift is now capped by highlight headroom → PASS (1.84%), skin hue 20.2° → 21.1°.
- **Frame comparison** (`engine/test/studio-grade-test.mjs`, the done-when): **11/11 PASS**. Per 9×16 block, the graded live monitor vs the graded render is as close as the ungraded live vs the ungraded cut (15.4 vs 15.0, the floor set by two different video decoders); the grade's colour shift agrees: live 13.4 vs render 15.6 for `clean`, 9.9 vs 11.9 for `teal-orange` (|ΔR|+|ΔG|+|ΔB|; about 0.7 level per channel apart, because the browser decodes the video ~2 levels brighter before the LUT). Picking a look in the Grade tab changes the live picture at once; Save & render rendered it. Studio graphics test (M7) still 11/11.
- Bug found: WebGL2 refuses a 3D-texture upload while flip-Y (set for the video frame) is on: the live grade was black until it was reset before the LUT upload.

**Reuse:** Tutorial (LUT + saturation + intensity preset); Snipp idea (same maths for preview and export, here as one LUT).
**Done when:** the preview and the render match on a frame comparison. ✅

### M9 SFX & music: ✅ done (2026-11-27)
**Goal:** sound design that is felt, not heard.
- [x] **SFX role taxonomy** (32 roles) covering all 10 Digital Empire folders, copied to `assets/sfx/digital-empire` (CC0): swipe-in/out, swish, whoosh, sub-drop, boom, slam, bell-hit, glass, impact, riser, heartbeat, tension, switch, click, pluck, pop, money, ding, notify, question, error, glitch, zap, scroll, computer, shutter, page, paper, funny, tick, bell. `engine/lib/sfxlib.mjs` indexes every file under `assets/sfx/` (role from name/folder, `roles.json` pins) and measures length, peak, the loudest 23 ms and its **hit point** → `assets/sfx/index.json` (all 234 mapped, none "other"). WAVs are read directly in Node (an ffmpeg start costs ~1.3 s on this PC: 5 min → 0.4 s).
- [x] Placement rules (`presets/default/sound.json`): landing sound by graphic kind, keyword swaps (money / mistake / tech words), swipes on full-screen panels, a sound per item, a riser into the biggest reveal; every sound placed by its hit; never on a cut (landings move just after, steps dropped); 0.15 s minimum gap; 22/min cap; levels relative to the voice's loudest 23 ms (Club levels, −8 dB). Cues anchored to graphics follow them; new graphics get rule cues; edits kept.
- [x] Music: the job's music (or any path); **drop = biggest bar-energy jump, placed on the reveal** (whole beats when the graphics were snapped to this track); the bars before the drop loop to fill the start when the drop is later in the video; a short track loops on bar lines (30 ms crossfade); fades; **sidechain duck** keyed by the voice; bed 19.5 LU under the voice.
- [x] Master to −14 LUFS / −1.5 dBTP (one gain + latency-compensated true-peak limiter, corrected until on target), **re-measured from the written MP4**
- [x] Stems kept separate (`sound/stems/voice|sfx|music.wav`, at master gain: their sum is the master before the limiter) for the Resolve export
- [x] Studio: the mix plays live from Web Audio (stems + each cue from its own file at the render's gain), SFX lane with draggable cues, Sound tab (stem levels, mute/solo, per-cue role + on/off, add a cue at the playhead), Save & render (tells Claude), MUSIC lane shows the bed, loop joins and the drop; Rendered plays `conform/cut-mix.mp4`
- [x] The mix follows the picture: rebuilding graphics or the grade re-muxes `cut-mix.mp4`; graphics that moved mark the sound stage stale
- [ ] Later: music search (copyright-free / Epidemic), several tracks per video, per-cue level curves, synthesized SFX

**Test results (`_test-raw`, 1:47, 9 graphics):**
- `benefic sound` PASS in 28 s: 18 cues (riser into the stat reveal; 4 cues dropped by rule: 2 on cuts, 2 too close), every graphic has a sound, 10/min, loudest cue 4.5 dB under the voice around it, music ducks 6.1 dB under words, bed 19.5 LU under, master −14.0 LUFS / −2.2 dBTP measured on the MP4.
- Independent checks on the written files: stems sum to the master (RMS error 0.0009; zero lag after fixing the limiter's 3 ms look-ahead), loop seam smaller than the track's own sample steps, SFX onsets at their planned starts.
- Drop test (synthetic 100 BPM track, 64 s, drop at 28.8 s): drop lands on the reveal at 75.40 s to the millisecond (level −29.9 → −18.8 dB at 75.4 s), music still comes in at 0 (intro bars looped), seams clean.
- Planted defect (a +22 dB impact on a cut + a pop 50 ms later): 3 checks failed (gap, on a cut, over the voice); restored mix passes.
- Studio sound test 16/16: live = render for the SFX alone (0.002%) and the whole mix (0.000%); +6 dB slider = 6.00 dB; dragging a cue 0.8 s in the SFX lane moved it, was heard there live, and rendered there (stem onset 11.828 s vs cue start 11.827 s); an added cue rendered; Claude told.

**Reuse:** Club `place_sfx.py`, `mix_music.py`; pack `mix.py`, `sfx_probe.py`; MGAE `music.mjs`; Digital Empire pack.
**Done when:** every graphic has an appropriate SFX, the music ducks cleanly, and the measured master hits target. ✅

### M10 Review & revisions loop: ✅ done (2026-11-27)
**Goal:** one or two rounds of notes take the edit from about 85% to done, and the system learns.
- [x] Note status machine (draft → sent → claude → fixed / wontfix → approved, or reopened → back to Claude). Each note now also stores **what the user saw** (a frame of the finished video: graphics, grade, captions), the `stage` and `target` Claude fixed, and on "fixed" an **after** frame at the note's moment in the new cut (mapped through the source clip + second, so a re-cut can't lose it)
- [x] **"Check fixes" tour**: plays only each fixed note's moment (2 s either side), before/after side by side, Approve (+ **make it a rule**) / Reopen with what's still wrong; a reload mid-tour (a render finishing) keeps playing
- [x] Partial re-render: notes are routed to their stage (cut / one graphic with `gfx --only` / captions / grade / sound); graphics and caption states were already rebuilt only when changed (M7); the mix re-muxes onto a new picture (M9). *Not built: patching a window of the final MP4 with crossfades (renders take about a minute, so no need yet).*
- [x] **QA** `benefic qa` (`engine/lib/qa.mjs`, no tokens): black, frozen ≥ 1 s, flashes (jump away and back within 0.5 s, at the full frame rate), graphic over the face, text too short to read, captions too short, doubled words, retakes left in (a 3-word phrase twice within 6 s), sound dropouts, clipping (real channels), **lip sync** (mouth motion following the face box frame by frame vs the sound level, median of 30 s windows); 10 fps contact sheets with white gaps and timestamps; a frame per issue; Checks tab lists the issues (click = seek). **Proved with a planted defect** (`engine/test/qa-test.mjs`)
- [x] **Bake it in**: an approved "make it a rule" note asks Claude to rewrite the rule (preset / skill / profile: rewrite, don't stack), `benefic bake` logs note + rule + the file's **diff** (against a snapshot taken when the notes were sent) in `NOTES_LOG.md`, and the note shows its rule in the Studio. `.claude/skills/review` holds the procedure
- [ ] Optional agent drafts (accept Claude's edits fully or partly): not built

**Test results (`_test-raw`):**
- QA on the finished mix: PASS in 14 s, lip sync +1 ms (5/7 windows agree), 3 CHECKs (two graphics a little short for their word count; "…and the functional product. And the functional product…", real emphasis, not a retake).
- Planted defects (qa-test 7/7): 0.4 s black at 40 s → found; 1.5 s freeze at 60 s → found; 2-frame flash at 85 s → found; sound delayed 160 ms → measured +162 ms; nothing else failed.
- Measuring the checker itself caught: a mono fold-down reporting 756 "clipped" samples on a −2.4 dBFS master (ffmpeg sums channels at −3 dB each), 10 fps sampling missing a 2-frame flash, point-sampled frames being too noisy for the flash threshold, jump cuts with a hand movement flagged as flashes, and a lip-sync measure (motion vs change of level, one median face box) that read +23 ms for a 160 ms delay; the experiment that picked the working one is in the session log.
- Revision round end to end (studio-review-test 15/15): note in the Studio → Claude gets it with the finished frame → fix (sound cue) → render → QA → fixed with the after frame at the same moment (2.16 s vs 2.14 s) → Check fixes tour plays 0.9–4.2 s and stops → Approve + make it a rule → Claude asked → rule rewritten in `presets/default/sound.json` → `benefic bake` logs the diff (`- …|paid|price|income` / `+ …|paid|income`) → the note links to the rule. (The test restores everything it changed.)
- Found on the way: Windows refused to replace `cut-mix.mp4` while the Studio streamed it to a paused video; renders now ask the Studio to release that file (`POST /api/release`) before retrying. And a play the browser blocks now pauses with a hint instead of showing ❚❚ over a still picture.

**Reuse:** Videohub notes/fix-tour idea, Club `check_frames.py` (gapped 10 fps sheets, flash rule, plant-a-defect), `measure_sync.py` idea, notes→rule loop; rubric Teach.
**Done when:** a full revision round runs end to end and a rule visibly changes in a skill or preset. ✅ (in the test, with the diff in NOTES_LOG.md)

### M11 Export: ✅ built (2026-11-27); Resolve import pending the one-click check
**Goal:** final files for posting, and a timeline you can open in DaVinci Resolve.
- [x] **MP4 presets** (`benefic export`, `engine/lib/export.mjs`): shorts/reels/tiktok 1080×1920, vertical-4k, youtube 1920×1080, youtube-4k. **Rendered from the camera originals** (the previews are 540p proxies): segments re-cut at the delivery size (near-lossless, cached), then ONE H.264 encode with the grade LUT + vignette, split-screen re-framing, graphics, captions and the master. NVENC when it works, x264 otherwise. Verified: probe, full decode, loudness of the written file, platform length, **every cut on the same frame as the approved preview**. *Copy to Downloads: not done (C: is full); on request.*
- [x] **DaVinci timeline: FCPXML 1.10 + OTIO** with a media folder:
  - V1 camera originals as frame-exact ranges with the camera's **timecode** (asset start), rotation + fit scale like the cut, camera sound kept muted (A1)
  - V2+ graphics as alpha ProRes clips (one lane per overlap), captions as one alpha clip on top (+ SRT)
  - final voice stem, raw mic ranges (muted, to re-pick takes), every SFX as its own clip at its mix level (placed so its file starts within a sample of the mix), the ducked music stem
  - markers: graphics, the music drop, review notes; `README.txt`, the grade `.cube`
  - not carried (README says so): the grade itself (apply the .cube), vignette, split-screen re-framing
- [~] Round trip in Resolve: Resolve 21.2 here is the **free** edition (external scripting is Studio-only), so `benefic export --resolve-check` installs a Lua script in Resolve's Workspace > Scripts menu; one click imports the FCPXML into its own project, lists every track and renders; `benefic resolve-check` compares. **Waiting for that click.**
- [ ] Optional Resolve Studio automation: not applicable (free edition)

**Test results (`_test-raw`):**
- Export (shorts) PASS in 4.8 min (first run 7.4 min, parts cached after): 1080×1920 25p H.264 + AAC, 106.680 s, decodes clean, −14 LUFS / −2.3 dBTP, 28/28 cuts frame-exact against the preview, mean difference 1.56.
- `engine/test/fcpxml-test.mjs` 10/10 (independent parser): 32 assets exist, V1 gapless 29 clips, 9 graphics on their frames, 18 SFX within a sample of the mix with the mix's levels, stems full length, camera muted, 11 markers, and at 15/15 visible cuts the source frame the XML points at (camera timecode 01:26:06:18 included) is the frame the MP4 shows.
- **Found a pipeline bug from M3/M5:** `-avoid_negative_ts make_zero` in the cut and polish muxes shifted the picture by the AAC priming (21 ms each time); the grade then rounded it to one frame, so **every preview after the grade (and the Studio's live voice proxy) ran one frame late against the sound**. The export (cut straight from the originals) was right; the check "every cut on the same frame as the preview" caught it. Flag removed (cut, polish, Studio voice proxy), the test job rebuilt: all stage files now start at 0 with 2667 frames. QA got two timing checks so it can't come back silently: the picture starts at 0 with the cut's frame count, and at up to 12 cuts the first frame after the cut shows the new shot and the last before it the old one (the preview before the fix: FAIL, 8/8 cuts late; after: PASS).
- Lip sync recalibrated on the verified export (the mouth leads the sound by ~38 ms in this measure); planted 160 ms delay → +179 ms, clean → +22 ms.

**Reuse:** cut.mjs part renderer (same clock), gfx.mjs composite and grade.mjs LUT logic (same filters at the delivery size), motus `timeline.json` as the data shape.
**Done when:** the FCPXML imports into Resolve with every track in place and matches the MP4 frame for frame at the cut points. (Independent check: ✅; Resolve itself: pending the one click.)

### M12 Presets & style sampling: ✅ built (2026-11-27)
**Goal:** new looks from references, without hand-coding each one.
- [x] `presets/<style>/` (`engine/lib/preset.mjs`): preset.json (extends, format, status, notReproduced), design.json (tokens, fonts, **captions**), beatmap.json, grade.json, sound.json, audio.json, export.json, templates/*.js, STYLE.md. Every stage reads defaults ← presets/default ← profile.json ← the style chain ← the job's own file. `benefic preset` (list / `--check` / `<job> <style>`: stages after the cut go stale, job files holding the old numbers are set aside). Job `grade.json` now holds only the job's own changes.
- [x] Caption knobs a style needs: maxWords (1 = one word at a time), case, weight, stroke, shadow, box, position/y, colour tokens, emphStyle (colour / serif italic / bigger), tracking, align, lineHeight.
- [x] **Style sampling** (`benefic style <name> --from <url|file>`, `engine/lib/style.mjs`): yt-dlp in the engine venv (Z:) or a file → WhisperX transcript (cached) → measured pacing (cuts at the native rate, wpm), captions (glyph-edge rows minus anything static for 3 s; centre, size, words per phrase, words-appear-as-spoken, outline), colour (shared with the grade: satRatio, neutral white balance, luma), sound (music bed and SFX from the pauses; "unsure" when there are under 3 s of pauses or no transcript) → draft preset + contact/hook sheets + spectrogram.
- [x] Grade **match**: a style gives the reference's grade numbers; `benefic grade` solves saturation / temperature / exposure per job on 12 frames (`grade/match.json`, the Studio uses it too), exposure only as far as the highlights allow; what a scene can't reach is reported.
- [x] **Measured method**: 7 analyst briefs per style (`analysts/*.md`: captions, type, layout, motion, colour, audio, pacing) run as background subagents (3 groups), Claude verifies against the measures and merges; `benefic style <name> --compare <job>` measures the edit the same way (tolerances, side-by-side sheet; MATCHES = 80 % of scored measures).
- [x] Effect-by-effect recreation: `notReproduced` per style; one effect at a time as a style template (`"script": "preset:<file>.js"` in gfx.json → `presets/<style>/templates/`) or an engine knob.
- [x] **Creator Skill Pack looks** as presets: pack-business, pack-personal, pack-fitted-stacked, pack-broll-stacked, pack-explainer, pack-glass-explainer, pack-visual-essay, pack-image-cluster, pack-ranking, pack-educational (16:9), pack-split-document (16:9); numbers read from the pack engines; Playfair Display Italic (OFL) added to assets/fonts.

**Test results:**
- `engine/test/preset-test.mjs` 13/13 (layering order, inheritance, validation catches bad colour/caption look/font file/grade look/SFX role, job switch stale + parked files, a broken preset can't be picked, caption knobs).
- **Done-when test:** `soft-ugc` sampled from a 101 s vertical UGC reel (the user's own brand asset, copied into the preset; the original untouched): measured 21 cuts/min, 182 wpm, captions at 66 % height ~58 px, ~6.5 words a phrase building word by word, no outline; three analyst subagents (captions+type, layout+motion+pacing, colour+audio) → no graphics at all, serif-italic accent words, no music, bright clean grade; verified and merged. `_test-raw` re-edited with it (captions only, matched grade, voice-only mix) and exported from the originals (PASS, 28/28 cuts frame-exact): **compare MATCHES 6/7** (caption centre 0.705/0.658, size 58/58 px, no yellow 0/0, 6.2/6.5 words a phrase, colourfulness 0.251/0.234; white balance differs: the test footage's warm wallpaper, the grade stops at a skin-safe limit). **Control:** the same job in the default style **DIFFERS 4/7** (yellow highlight words 0.29, colourfulness 0.351, white balance), so the comparison tells the styles apart. Reports: `presets/soft-ugc/reference/compare-_test-raw/compare-{soft-ugc,default}.md` + side-by-side sheets; the soft-ugc export is kept there as `edit-soft-ugc.mp4`. The test job was restored to the default style afterwards.
- URL path: a 20 s section of a YouTube video downloaded and measured in 73 s (title/channel kept).
- Found and fixed while testing: wallpaper read as captions (static-texture filter), a dark background read as an outline (thin-ring test), mean scene brightness/warmth as a grade target (replaced by satRatio + neutral white balance + highlight-limited exposure), pop-in captions counted as phrase changes, music/SFX guessed from 0.7 s of pauses or without a transcript (now "unsure"), local references overwriting their copied path. A glyph-fill "weight" measure was tried and dropped (bright walls swamp it).

**Not reproduced by soft-ugc (effect candidates):** B-roll cutaways (~70 % of the reference), the stacked mixed-size hook, per-word fade-in, captions jumping top/lower per shot.

### M13 Orchestrator: ✅ built (2026-11-27)
**Goal:** "drop and go."
- [x] `benefic edit <job>` (`engine/lib/edit.mjs`) + `.claude/skills/edit`: intake → (style) → transcribe → cut → audio → beat map → graphics/captions → colour → SFX/music → review → export as 30 steps of three kinds: **run** (the engine; `--go` runs them back to back), **claude** (judgement: cut plan, cut check, beat map, graphics text, look, sound check, QA look; marked with `--done`), **gate** (the user approves in the Studio). Stops on a failed step or a report that says NEEDS A LOOK.
- [x] PLAN.md gates: todo / skipped / approved; resumable from project.json at any time; layers off → stage marked skipped (`--no-graphics`, `--clean-cut`, …); graphics off + captions on → an automatic all-face beat map; music/SFX switches written to sound/sound.json.
- [x] Asks once (the skill: style, layers, music, gates; `edit.json`); stages outside the user's gates are auto-approved only when their own checks passed. Progress in the Studio's top bar (next step, 👉 when it is the user's turn).
- [x] Model routing in the skill: the main session (Opus) plans and judges; Sonnet subagents build bespoke graphic templates and run style analysts.
- [x] The review stage can now finish: QA PASS with no open notes = review done (awaiting the user's approval).
- [x] Lip-sync repair found by the test: cut plan `"clips": {id: {"avShiftMs": n | [[srcSec, ms], …]}}` shifts the picture (never the sound), per segment in whole frames, never across a hard picture change in the source (the first frame after a baked-in cut is held instead); recorded per segment in timeline.json (`shift`, `hold`) and used by the cut, export, FCPXML and QA alike. QA writes the suggested `avShiftMs` (fit over its windows, on top of any shift already there).

**Test results:**
- `engine/test/edit-test.mjs` 13/13 (step list follows layers/gates/style, resumes from project.json, --go stops at claude steps, gates can't be --done'd, skips run, captions-only plan, unknown style refused).
- **Done-when test:** a fresh drop `inbox/_test-m13` (90 s, Sony card folder + Audacity mic) taken through `benefic edit` with gates = review only:
  - Claude's steps:
    - cut plan: dropped an opening fragment, a restated line and a cut-off ending; verify PASS 100 %;
    - beat map: 8 graphics, 32 % on screen; the graphics check made two fixes;
    - graphics text, look, sound check, QA look.
  - QA found the camera file's own sound drifting late against the picture (+125 ms in the cut, +150…+214 ms in the original). Its suggested shift brought it to **+30 ms, 5/5 windows**. A 3-frame flash at a baked-in jump cut, caused by the shift, was caught by QA's flash check and fixed by the hold.
  - Review done (QA PASS).
  - Waiting for the user's approval in the Studio; then export + the Resolve one-click check (session 13).

---

## 2b. Integration milestones M14–M19 (agreed 2026-11-28: in order M14 → M19)
From the ten-repo study (`02-FEATURES.md` §14). Same loop as before: build, test by measuring, update docs and memory.

| # | Milestone | What gets built | From | Done when |
|### M14 Engine upgrades: ✅ built (2026-11-28)
- [x] `benefic fetch <job> <url>` (`engine/lib/fetch.mjs`): yt-dlp from the venv, into `inbox/<job>/<broll|raw|music>` or `assets/sfx/fetched`, through `.cache/tmp` (a failed download leaves nothing in the inbox). H.264 + AAC preferred (`-S vcodec:h264,res:N`). `--section` (with keyframes at the cuts), `--audio-only`, `--subs`, `--chapters`, `--thumb`, `--cookies`. A `.fetch.json` sidecar holds url, title, uploader, **licence**, section and the probe; repeats are cached. Intake skips sidecars and `fetch-extras/`. `style --from <url>` uses the same downloader. YouTube: `yt-dlp-ejs` + Benefic's own Node as the JS runtime (`--js-runtimes node:<exe>`); doctor checks it.
- [x] `--fast` (large-v3-turbo) for transcribe, cut verify and style references. Measured on `_test-raw`'s verify audio: 23 s vs 57 s, 98.8 % the same words, same timings (the same aligner).
- [x] Voice polish (`polish.mjs`):
  - auto-declip (`adeclip`) when flat-topped peaks are measured;
  - `--enhance` RNNoise (`arnndn`, `sh.rnnn`: speech in recording noise, the models are not under copyright);
  - `--level` (`speechnorm`); `--declick`.
  - The clean-up half is rendered once (float) and only gain + dynamics run in the loudness loop (adeclip had made 5 passes take 20+ minutes).
  - Report row: clipped peaks before → after.
- [x] HDR → SDR (bt709, hable): the proxies already had it; **the full cut and the export from the originals didn't** (HDR phone or fetched clips would have come out washed out). Now one `sdrVf()` filter is used for all three (cache keys change only for HDR clips).
- [x] ffmpeg cross-checks:
  - QA runs `blackdetect` / `freezedetect` / `silencedetect` beside its own detectors. Anything only ffmpeg sees becomes a "check"; dead air ≥ 1.5 s is flagged; the counts are in the report.
  - Style pacing records `scdet` cuts and the share of ours it confirms.
- [ ] Not done, on purpose: VMAF on the export. There is no clean reference: the preview is a 540p proxy, and the near-lossless parts have no grade or graphics. The export's frame-exact cut check stays the verification. The ffmpeg `whisper` filter: not needed (WhisperX with turbo covers it).

**Test results:**
- `engine/test/m14-test.mjs` 10/10: sections; a synthetic PQ/bt2020 HEVC clip is flagged HDR, and the export filter gives bt709 with all frames, mean luma 124; scdet confirms 35/36 (97 %) of the soft-ugc cuts; intake takes the fetched clip and music, not the sidecar or thumbnail.
- `engine/test/audio14-test.mjs` 10/10 on a copy of `_test-raw`'s voice:
  - default chain passes;
  - auto-declip stays off on a clean voice;
  - `--enhance` level with the FFT chain on this quiet mic (−61.2 vs −61.5 dBFS);
  - `--level` passes (LRA 3.9 → 4.4: no gain on a steady voice);
  - planted clipping (peaks 1.6x over full scale): 69 flat runs → 1, still −16.2 LUFS / −1.4 dBTP;
  - the run takes 1.5 min (was 20+ min).
- `engine/test/qa-test.mjs` 9/9: ffmpeg agrees on the planted black and freeze; the clean video gives no ffmpeg black or freeze.
- Live: `benefic fetch _test-fetch <Big Buck Bunny, CC-BY> --section 0:10-0:16 --subs --thumb` → 6.0 s 1080p H.264, licence recorded, thumbnail in fetch-extras; a repeat is cached; `--as music --section 60-75` → 15.0 s WAV; intake clean.
- Regression: preset 13/13, edit 13/13, fcpxml 10/10; `style soft-ugc --compare _test-raw` unchanged (default-style control DIFFERS 4/7, as before).

---|---|---|---|---|
| M14 | Engine upgrades | `benefic fetch` (yt-dlp: B-roll, music, SFX, a time range, captions, chapters → inbox + sidecar; `fetchRef` reuses it); `--fast` (large-v3-turbo) for reference transcripts and verify; audio `arnndn` / `adeclip` / `speechnorm` options; `scdet` in style pacing; HDR → bt709 at intake; `libvmaf` + native detect filters in QA/export; doctor checks the yt-dlp JS runtime | yt-dlp, whisper, ffmpeg | each option is measured before/after on `_test-raw`; fetch drops a clip with a sidecar |
| M15 ✅ | Cut & voice precision | per-island transcription (silero-vad) + hidden-restart check in verify; energy-floor edges + blink-safe edges (face landmarks); script-aligned take picking (Smith-Waterman) when a script is given; voice smoothing at joins (35 ms equal-power, level match, room tone); flicker ratio + seek-order check in QA; look-away cover rule | ghost-editor | fewer missed restarts and no mid-blink cuts on the test takes, measured |
| M16 ✅ | GSAP + HyperFrames blocks | vendored GSAP, `MG.tplGsap`, async `ready` hook, `globalTimeline` fallback; `benefic gfx --import-hf <block>` (tokens, local assets, check-page passes); about 8 blocks (lower thirds, handwritten marks, count-up, notification/social cards) + 4–6 caption styles; platform safe-zone table | HyperFrames, motion-skills, ghost-editor | an imported block renders in the Studio = in the render, in 9:16 and 16:9 |
| M17 ✅ | 3D graphics | vendored three.js, `threejs-skills` as a reference skill, WebGL release per graphic; templates: 3D stat slam, orbiting cards (then turntable, 3D bars) | threejs-skills, HyperFrames orbit-card | a 3D graphic renders deterministically (same frames in any seek order) with clean alpha |
| M18 ✅ | Clip mining + auto-reframe | `benefic clips <job>`: rubric-scored candidates from a long recording → snapped → child jobs, picked in the Studio; time-varying smoothed 9:16 crop from YuNet boxes (dead zone + EMA), cursor pan for screen recordings; study `shorts-generator` for active-speaker switching | claude-shorts (+ shorts-generator) | a 20+ min recording becomes ranked clips; the reframe keeps the face in frame with no jitter |
| M19 ✅ | Matte & transitions | BiRefNet-portrait matte for chosen ranges (temporal filter) → text behind the speaker, bg swap/blur; about 12 eased xfade transitions with the voice kept as a hard cut | ghost-editor | words behind the head pass a visual check; transitions measured in QA |

**Not doing:** MotionClone (doesn't fit 8 GB, 2 s at 512 px); installing openai/whisper (faster-whisper already covers it); the HyperFrames CLI as a second render path.
**Later candidates (clone first if wanted):** cutroom, hermes-video-editing (stabilise), lemo-opuscar film styles, claude-video-effects, baocut (dubbing), beat-synced-edit.

---

### M15 Cut & voice precision: ✅ built (2026-11-28)
From ghost-editor (MIT; read, rewritten in Benefic's own code). New: `engine/lib/precision.mjs`, `engine/py/precision.py` (vad, parts, eyesheet), `engine/py/facescan.py`.
- [x] **Speech islands** (silero-vad 6.3, MIT, ONNX model inside the pip package, installed `--no-deps` so torch / onnxruntime stay pinned): `cut --suggest` transcribes every island the transcript has no words for **on its own** and lists it under its line ("speech the transcript missed, heard on its own as …"). 23-min mic: 227 islands in 9 s.
- [x] **Hidden-restart check in verify** (ghost subcheck): every kept piece is split at its internal pauses (≥ 0.15 s) and each part is transcribed on its own (turbo); two parts opening with the same words = `RESTART` (and `RESTART-ACROSS-JOIN`). Verify fails on them.
- [x] **Energy-floor edges**: already Benefic's rule since M3 (quiet = room noise + 14 dB, the same as ghost's floor + 14 dB). Nothing to add.
- [x] **Blink-safe edges** + **edge-eyes sheet**: a per-frame face scan of the kept stretches (YuNet landmarks on the proxy; the clip's rotation applied; cached and extended in `analysis/face/<clip>.scan.json`). An edge on closed eyes slides ≤ 6 frames, only through quiet audio, never into a word. `plan/edge-eyes-<clip>.jpg` shows the eyes at every segment's first and last frame for a person to look at.
- [x] **Script-aligned takes** (Smith-Waterman, fuzzy word equality): `inbox/<job>/script.txt` or `--script` → every attempt at every line, and the draft plan keeps the last clean full take (up to 2 extra words = still clean: a paraphrase is not a stumble).
- [x] **Voice smoothing at joins**: 35 ms equal-power crossfades from real audio handles (length unchanged), raw-contiguous joins left alone, per-take level matched to the median (±3 dB, mean power inside the words). Room tone: not built. The crossfades leave no silent gaps to fill, and polish denoises afterwards.
- [x] **Flicker ratio** in QA (a frame differing from both neighbours while they agree, flag > 2.5) and **seek order** in `benefic gfx` (each graphic seeked forward, then backward after a far jump, must give identical pixels).
- [x] **Look-away cover rule**: `conform/look.json` (keep = blink, glance or small nod; cover = head past 12° for 3+ frames, eyes shut over 0.5 s, face lost over 0.5 s, or turned past 8° for over 0.5 s) → `timeline.json` "cover" → `plan --suggest` tags those sentences "look-away: cover it".

**Test results** (`engine/test/m15-test.mjs` 21/21, on `_m15-cut` / `_m15-gfx`: throwaway copies of `_test-raw`, hard-linked):
- Script takes: the intro line said 10 times (7 full) → the picked takes are exactly the hand-checked plan's (#37-50, #262-277).
- Planted restart ("If your customers are comparing- … If your customers are comparing you on price…") flagged part by part; the clean piece has no flag. (Turbo's whole-file listen also heard this one: the part check is for the restarts it merges, not a claim that whole-file always misses them.)
- Voice joins, the same plan both ways: 28 joins, median level dip −3.2 dB (8 ms fades) → −0.5 dB (35 ms crossfades), the same length to the sample, no added clicks (median sharpness +1.1 dB both; worst 17.1 → 11.5 dB). Take levels spread 4.9 dB across 22 takes. (First version used a percentile of the frames as ghost does: it exaggerated the gaps 3-4x against EBU R128 LUFS and pushed every intro take +3 dB. Switched to mean power.)
- Face, against frames checked by eye: 4 blinks/closures flagged, 4 open frames not; the 2 look-aways checked by eye (head turned 21°; turned 12° for 1.3 s) are cover windows, blinks stay on screen.
- Blink-safe rule: slides through quiet only; with no quiet room the edge stays and says so.
- Seek order: the planted stateful template is caught; the stock templates are identical both ways, 4 of 4 runs.
- Full cut of `_m15-cut`: verify PASS, 38 parts listened to one by one, 0 restarts, agreement 98.3 %, every edge CHECK heard intact; 4 cover windows, 84 blink/glance windows kept.
- Regression: preset 13/13, edit 13/13, fcpxml 10/10, qa 9/9 (the flicker check adds nothing on the clean video), m14 10/10, audio14 10/10, studio-gfx 11/11.

**Measured limits (honest):**
- Blink detection: on the `_test-raw` dry run, 2 of 58 edges were flagged and slid off (both right by eye), but about 8 edges show shut or lowered lids by eye. YuNet's 5 landmarks have no eyelids, and eye contrast and white-of-the-eye measures were tried and failed at 540p (contrast was right about half the time; the white of the eye is 2 % of the patch). Hence the edge-eyes sheet: look. A real fix needs an eyelid landmark model (e.g. MediaPipe FaceMesh, eye aspect ratio), a model download for the user to OK.
- Found on the way: (1) ffmpeg's `select` expression gives up past about 100 terms, so the face scan decodes in groups of 24 ranges, each from an input seek (identical frames verified). (2) A screenshot taken straight after a seek can show the previous paint: the seek check waits two animation frames (stock templates "differed" 3 of 4 runs without it). The graphics render loop doesn't wait; 6 rendered graphics showed no stale frames (repeats are only holds), so it was left as is.

### M16 GSAP + HyperFrames blocks: ✅ built (2026-11-28)
- [x] **GSAP** 3.14.2 vendored (`engine/gfx/vendor/gsap.min.js`, the official build; no network calls in it). The global timeline is paused and `force3D` is off: nothing moves except on `MG.seek`.
- [x] **`MG.tplGsap(name, spec)`** in the graphics runtime: a block lives in a shadow root (its CSS and ids can't clash); its paused timeline is seeked with intro → hold → exit mapped onto the beat's `on`/`off`; the drawn part is cropped and fitted into the region (grown until the smallest checked text reads, as far as the region allows). **Async `ready`** (fonts, images; WebGL in M17) awaited before measuring; a template can report its own hold point. **globalTimeline fallback**: tweens made outside a timeline are moved into one. `MG.tok()` gives scripts a token's real colour. `MG.state()` = an exact DOM snapshot (through shadow roots) for seek checks. check-page sees inside shadow roots.
- [x] **`benefic gfx --import-hf <block>`** (`engine/lib/hfimport.mjs`): a registry block → `presets/default/templates/hf-<block>.js`. Colours → design tokens by role (alpha → `color-mix`, script colours → `MG.tok`), fonts → `var(--font-*)`, SVG colour attributes → style, `will-change` dropped, CDN tags dropped, assets copied, text slots found (mixed text with inline tags = one slot), `CONFIG` blocks get the job's overrides. The block's script is refused if it reaches network, storage or eval (`--allow-net` after reading it).
- [x] **9 blocks**: 8 imported (`hf-lt-clean-bar`, `hf-lt-kicker-name`, `hf-lt-soft-pill`, `hf-macos-notification`, `hf-mk-progress-stat` (count-up), `hf-mk-callout-highlight`, `hf-yt-comment-card`, `hf-x-post`) + `hw-mark` hand-ported from hw-underline / hw-callout-circle (underline / circle / strike, with the "boil" wobble, pure in t). Hand adaptations, marked in the files: comments and highlight text from the beat, highlight sweep follows speech and fades by opacity (an interpolated colour is off-palette), white-on-footage schemes, the X post's `onStart` count change rewritten as a pure `onUpdate`, the kicker's 22 px label to 36 px for phones.
- [x] **5 caption looks** ported from HyperFrames caption components: `highlight`, `pill`, `wipe`, `neon`, `slam` (tokens only, pure in T, the state key carries every value).
- [x] **Platform safe-zone table** (ghost-editor's measured app chrome): `design.json` `"safe": {"platform": "all"}` = union of Instagram / TikTok / Shorts (220 px top, 480 bottom, 150 right at 1080×1920); `instagram`, `tiktok`, `shorts`, `none`.
- [x] Templates in `presets/default/templates/` are usable by name (`{ "template": "hf-…" }`); the base layer was missing from the lookup (M12 bug) and the Studio didn't serve preset templates (`/presets/<style>/templates/` route added).

**Test results:**
- `engine/test/m16-test.mjs` 85/85 (headless Edge, the real graphics page, 9:16 and 16:9): every block draws the beat's words, on-token colours and fonts, inside its region; nothing before `on`, everything in at the hold; same DOM and same picture forward and backward; the X post's like count 10.9K → 11.0K → 10.9K on seek; the importer leaves no hex colour or CDN reference and refuses a block that fetches; 5 caption looks × 2 formats show words as spoken, tokens only, same state both ways. Sheets of every block and look were checked by eye.
- `engine/test/m16-studio-test.mjs` 10/10 (the done-when): `_m15-gfx` with hw-mark on B01, kicker on B03, clean bar on B05, highlight on B13, soft pill on B17, `benefic gfx` PASS (rendered, composited, captions in `highlight`); the Studio's live page vs frames from each rendered ProRes 4444 `.mov`: hold frames identical, moving frames identical within a 1-pixel neighbourhood.
- Regression: m15 21/21, studio-gfx 11/11, qa 9/9, edit 13/13, preset 13/13, fcpxml 10/10, m14 10/10.

**Found on the way (measured, fixed):**
- Screenshots of the same state differed with seek history: `will-change` (Chrome kept a layer's old rasterisation when it scaled: 1,029 px on the soft pill → 0), GSAP's `force3D: "auto"` (elements moving on/off GPU layers: 2,280 px → 0), and `backdrop-filter` (blurs nothing on a transparent page). All three are switched off in a block's shadow root.
- Byte-exact screenshot comparison is too strict (raster noise up to 43 px on a clean block) and too loose for small changes (a changed count is ~20 px): seek checks now compare the **DOM exactly** first, pixels second (`engine/lib/png.mjs`, a small PNG reader; > 0.5 % of the image changed by > 40 levels). `benefic gfx`'s seek check uses the same rule.
- Studio vs render on a moving frame: the same page, but Chrome places moving text a sub-pixel differently when it paints every frame (the render) than when it jumps there (the Studio). Ruled out: capture lag (waiting changed nothing), compositor timing (`--run-all-compositor-stages-before-draw`), DOM (identical), the encoder (render page = .mov exactly). Within a 1-pixel neighbourhood it is 0 px; the render pipeline stays as it was. `BENEFIC_GFX_DUMP=<dir>` saves the exact frames the renderer encodes (debug).
- An `onStart` side effect fires while a block is measured at import time, so the X post showed the end value from the first frame: the importer warns about `onStart`/`onComplete`; they must become pure.
- The test harness itself: navigating to the same URL again left `window.MG` of the old page visible, so cases ran on a page that was reloading. Each case now has its own URL.
- Changing the safe area to the union moves 9:16 graphics' allowed band (top 250 → 220 px, bottom margin 422 → 480): existing jobs re-place and re-render on their next `benefic gfx`.

### M17 3D graphics: ✅ built (2026-11-28)
- [x] **three.js r185** vendored as a classic script (`engine/gfx/vendor/three.min.js`, built by `engine/tools/build-three.mjs` from the official ES module build HyperFrames ships; only the import/export lines change: the renderer opens `page.html` from `file://`, where Chrome refuses ES modules). Loaded only when a 3D graphic is on the page.
- [x] **`MG.tpl3d(name, spec)`**: `build(x)` returns `{ scene, camera, update(t) }`; every seek poses the scene from `t`, renders synchronously and copies into the graphic's 2D canvas. **One shared WebGL renderer** per page (20 3D graphics = 1 context; Chrome drops contexts past ~16), `MG.release()` frees it, `MG.load` disposes old scenes. Helpers: token colours, `label` (text as an alpha mask: no dark fringe), `textMat`, `mirror` (a transparent DOM twin over the projected label so check-page reads 3D words, size and font), `fit`, seeded `rng`.
- [x] **3 templates** in `presets/default/templates/`, usable by name: `3d-stat` (number slams in as stacked 3D type, counts up, shock ring, label), `3d-orbit` (cards on a tilted ring, each turns to the front on its word, fog depth), `3d-bars` (rising bars, values count up, names under, biggest in accent). Turntable: later (needs an image/screenshot input).
- [x] `threejs-skills` (MIT) copied as reference docs: `.claude/skills/graphics/reference/threejs/` (13 topics + a README of Benefic's overriding rules); graphics skill updated.

**Test results:**
- `engine/test/m17-test.mjs` 69/69 (headless Edge, WebGL, 9:16 and 16:9; 4 cases incl. a comma number): three.js loads on demand; each template draws in its box, shows the beat's words at ≥ 30 px in token fonts, nothing before its word, nothing left at the end; **clean alpha** (no dark fringe: 0 % of edge pixels); **same render in any seek order** (8 frames forward / backward / shuffled, 8 cases: in the final run 61 of 64 frames bit-exact in both later orders, the other 3 off by 1 level on 1–2 px; an earlier run had one edge pixel off by 52: the GPU's noise floor); a fresh page gives the same frames; a planted stateful 3D template is caught (7,058 px); 20 graphics share 1 WebGL context; release loses it.
- `engine/test/m17-job-test.mjs` 11/11 (the done-when in a real edit): `3d-orbit` on B07 and B15, `3d-stat` on B13 of `_m15-gfx` → `benefic gfx` PASS (check-page, seek order, ProRes 4444 with alpha, composite); **Studio (http, live) = the rendered .mov: 0 px differ** on 6 frames (moving and hold); the job's own graphics put back and rebuilt.
- Regression: m16 85/85, m16-studio 10/10, studio-gfx 11/11, m15 21/21, preset 13/13, qa 9/9.

**Found on the way (measured, fixed):**
- Text textures with transparent texels filtered their black into the letters (a dark fringe on every 3D label): labels are now opaque coverage masks used as `alphaMap` with the token colour.
- Count-up labels rendered differently by seek order. Three causes, each measured: Chrome moves a much-redrawn 2D canvas to the GPU, whose text rasterises differently (labels and the display canvas are CPU canvases now); re-uploading into one texture (one texture per string now); and mip levels on a label that changes texture between frames (GPU, CPU-canvas and raw-data mips all showed it): a changing label has no mips and is drawn near its on-screen size.
- The GPU is not bit-exact: now and then 1–2 pixels differ between identical draws in any template (usually 1 level, once an edge sample by ~50). The checks allow 4 pixels per frame; a stateful template moves thousands.
- The screenshot adds compositor rounding that un-premultiplying blows up on nearly transparent edge pixels (alpha 5: ±50 in RGB): 3D frames are compared premultiplied (as composited).
- Changing the runtime re-renders every graphic of a job once (the render hash includes the runtime code); 3D renders at ~3 frames/s on this PC (a 4 s fullscreen beat ≈ 45 s).

### M18 Clip mining + auto-reframe: ✅ built (2026-11-28)
- [x] **`benefic clips <job>`** (`engine/lib/clips.mjs`): `--suggest` numbers every sentence of a long recording (from the cut's kept words if the parent was cut) and lists cheap signal windows (hook words, back-references, length, fillers) → `clips/candidates.md` + a draft `clips/clips.json`; Claude reads the transcript and scores 8-12 clips on claude-shorts' rubric (hook .30, standalone .25, emotion .20, value .15, payoff .10; 15-60 s, sweet spot 25-40, ≥ 60, 2 min apart, two hooks that don't repeat the opening). The build validates (overlap, scores, ids), snaps (start on the sentence, end on . ? ! within 3 s + 0.3 s air, never into a neighbouring word), ranks, makes thumbnails + a sheet → `clips/ranked.json`, `clips-report.md`.
- [x] **Studio Clips tab** (`engine/studio/ui/clips.js`): each clip playable from the proxy, its five scores as bars, hooks, why, warnings; tick → "Make the ticked clips" → `clips/picks.json` + a `studio_wait` item for Claude.
- [x] **`--make C03,C07`**: one child job per clip (`<job>-c03`): media, proxies, transcript, face scans hard-linked (no copy), cut plan = the clip (the parent's kept segments inside it), `clip.json`, `"format": "9:16"` + `"reframe": {"mode": "face"}` for a wider source; then the normal pipeline.
- [x] **Auto-reframe** (`engine/lib/reframe.mjs`, any job with plan `"format": "9:16"` and a wider source): YuNet every 5 frames on the proxy (`facescan.py` gained `step` and every face), subject kept by continuity, dead zone, zero-phase smoothing with padded ends, speed limit, a hard cut in the crop at every shot change in the source; shots with no face → `fit` (the whole frame over a blur: slides) via an overlay switched on for those frames; `cursor` mode follows a screen pointer; keys (crop left edge per output frame, simplified to 0.5 px) in `timeline.json` V1[].reframe, applied with ffmpeg `sendcmd` → `crop` in the proxy cut and the export from the originals, drawn identically in the Studio's live edit; the Resolve timeline gets each clip at its crop's mean position (deviation reported).
- [ ] Not done: active-speaker switching (`shorts-generator` not cloned); Resolve gets still positions, not the moving crop.

**Test results:**
- `engine/test/m18-test.mjs` 18/18 on `_test-long` (35 min MIT OpenCourseWare lecture, CC BY-NC-SA, fetched for testing): 9 clips ranked from 35.4 min (one at 59 left out), rubric order exact, every clip on sentence boundaries and . ? !, 15-60 s, no overlap, edges between words; planted overlap / missing score / reversed ids refused; two children made (proxy hard-linked, 3 links); **on the real footage** the rendered 9:16 cuts show the lecturer's face on 482/493 and 237/237 tracked frames, none touching the edge, 0 direction reversals in 29 segments; the slide shot is fitted; the Studio Clips tab lists all 9 with thumbnails, ▶ plays from the clip's start, ticking sends the pick to Claude.
- `engine/test/m18-reframe-test.mjs` 11/11 on `_test-reframe` (a real 40 s talk composited into 1920×1080 along a known path + a screen recording with a pointer on a known path): face region inside the crop on 882/882 frames through drift, a fast move, a ±12 px sway (crop still: range 0.00 px), a camera cut at 20 s (found; a 923 px jump, no pan), and a second smaller face (ignored); no lag beyond the dead zone; pointer inside the crop 311/311; the rendered crop is the keyed crop (mean diff 0.53 vs 23 for ±8 frames); YuNet on the rendered cut finds the face on 441/441 frames, never at the edge.
- Export of a reframed child (`_test-long-c09`, shorts 1080×1920 from the 1920×1080 original): PASS, 10/10 cuts frame-exact, mean difference 2.14 vs the preview.
- Regression: fcpxml 10/10, qa 9/9, edit 13/13, preset 13/13, m15 21/21, studio-ui 12/12, studio-gfx 11/11 (10/11 once when run straight after studio-ui: timing), studio-review 15/15 (after rebuilding _test-raw's audio: studio-ui re-cuts the job, as logged in session 10).

**Found on the way (measured, fixed):**
- **Joining cut parts with different colour tags** (a bt709-tagged source next to an untagged proxy) made ffmpeg rebuild its filter graph mid-stream, so every later "select frame n" counted from the join (the export check, QA, composites could pick the wrong frame). Every cut part is now tagged bt709/tv.
- The export's "every cut frame-exact" check compared one frame: on a speaker standing still, encoder noise picked ±1 at random (4 of 10 joins "off", all exact over 6 frames). It now compares the first 6 frames and needs a clear win to call an offset.
- The smoother lagged at segment ends (the backward pass began from the forward pass's lagging value: a lecturer walking off ended a third of a crop width behind). Ends are padded with held values.
- ctranslate2 sometimes crashes on exit (code 127, empty stderr) after writing a complete part transcription: a fresh, complete result is now accepted, anything else still fails.
- Test-harness trap (documented in the tests): an image output of `select=eq(n,k)` needs `-fps_mode passthrough`, or ffmpeg hands back another frame.

### M19 Matte & transitions: ✅ built (2026-11-28)
- [x] **Person matte** (`engine/py/matte.py`, `engine/lib/matte.mjs`): BiRefNet-portrait (MIT weights, 885 MB safetensors; model code vendored in `engine/py/vendor/birefnet`, read in full, loaded directly, never `trust_remote_code`) in torch fp16 on the RTX 3070 (~0.32 s/frame), for chosen windows only; median-of-3 + dead-band EMA temporal filter, colour-guided fast guided filter in torch, gentle levels; alpha-only FFV1, cached by video + window; computed on the picture it is composited over (the preview cut, or the export's own parts at the delivery size).
- [x] **Words behind the speaker**: `gfx.json` graphics.<id>.`"behind": true` → the graphic, then the speaker cut out on top (preview composite, export, sheet; Studio live edit via a VP9-alpha `gfx/<id>.fg.webm`). A `behind` layout band (the top of the head overlaps the words); `gfx.json` `"layout"` can now move any graphic. **Visual check** at the hold frame: share of each word under the speaker (> 45 % FAIL unreadable, < 3 % CHECK no effect).
- [x] **Background** windows: `gfx.json` `"background": [{from, to, effect: blur | dim | swap, amount, image}]` (Studio live: `gfx/BGn.bg.webm`).
- [x] **12 eased transitions** (`engine/lib/transitions.mjs`): dissolve, dip, flash, smooth-left, smooth-up, slide-left, push-up, wipe, circle, zoom, blur, pixelize; eases linear / in / out / inout / expo by warping the window frames' timestamps (stock xfade has no easing); cut plan `"transitions": [{join | at, type, dur, ease}]`; windows centred on the join from source handles with each segment's exact picture filter (rotation, reframe crop: tagged so two crops share one graph), spliced in; **picture only, the voice a hard cut, the length unchanged**; recorded in timeline.json; re-rendered from the originals in the export (before the grade); the Studio's live edit shows them from the rendered cut.
- [x] **QA measures transitions**: no pop at either end, steady travel from shot to shot, eased (judged only when the shots differ far more than the footage moves); transition windows exempt from the flash / flicker / black / blackdetect / frame-exact-cut checks. QA's frame-exact check now crops reframed sources the same way (an M18 gap).

**Test results:**
- `engine/test/m19-test.mjs` 16/16: matte on the GPU for the beat only (73 frames, 319 ms/frame), 49 % cover, mean frame-to-frame change 0.5 levels; behind word "PRICE?" 13.4 % covered; **on the composite, where the head is the picture is untouched (mean change 4.95, x264 noise) while around the head the word shows (75.0)**; background blur moves the background 36.8 and the speaker 4.0; planted word over the face refused (66 % covered); Studio live edit draws the speaker over the graphics in the beat (17,368 lit samples), nothing after it; a dissolve between two different shots measured: **ease-in-out follows its curve within 0.06, linear within 0.02**; voice.wav byte-identical with and without the transition; QA measures it (no pop, progress 0.07 → 0.57 → 0.90); all 12 types render on the user's rotated take, the cut keeps its 2,670 frames, QA finds no pops and no false flash/black/flicker.
- Exports from the originals at 1080×1920: `_m15-gfx` with the behind word + background blur (mattes recomputed at full size): PASS, 28/28 joins frame-exact, hair edges clean over the letters by eye. `_test-long-c07` with 4 transitions re-rendered from the original: looks like the preview (mean difference 2.05), but one join (14.40 s: a 22-frame, nearly still, one-word segment, 16 frames before the zoom window) is called 1 frame off. **Open, not M19:** identical with the transitions removed, and the source and proxy are verified frame-aligned there (offset 0 best at 4 points around 25 min).

- Regression: m16 85/85, m16-studio 10/10, m17 69/69, m18 18/18, m18-reframe 11/11, m15 21/21, qa 9/9, fcpxml 10/10, edit 13/13, preset 13/13, studio-gfx 11/11, studio-review 15/15, studio-ui 12/12 (qa / fcpxml / studio-gfx first failed on a stale _test-raw chain left by studio-ui re-cutting the job; rebuilt audio → plan → graphics → grade → sound → export, then all pass; m18's face check now skips transition windows, where a slide or zoom moves the face on purpose).

**Found on the way (measured, fixed):**
- The split-screen step in the graphics composite always split `[0:v]` itself (ignoring the current picture): fine alone, broken with anything before it. It now takes the current label (as the export already did).
- Two reframe crops in one filter graph would share the `crop@rf` instance name (both receive both command files) and their labels: `reframeVf` takes a tag.
- The Studio served .webm as application/octet-stream; now video/webm (and .mov video/quicktime).
- QA's frame-exact cut check compared reframed cuts with the uncropped 16:9 source (meaningless "early" cuts on the lecture): it crops the same way now.
- The `_m15-gfx` test copy had no proxies (the Studio could not play it live): hard-linked from `_test-raw`.

## 2c. M20 Motus styles + engines: ✅ built (2026-11-29)
**Approach (changed from the port plan, agreed in session 20):** motus styles draw the whole 1080x1920 frame (footage, cut-out, graphics, captions, sound) while Benefic's graphics are alpha overlays, so instead of porting 120+ elements into Benefic's runtime the motus engine v0.5.1 is **vendored whole and unchanged** (`engine/vendor/motus/`, MIT; `VENDORED.md`) and Benefic bridges to it. motus's own suite on Windows: 119 pass, 0 fail, 3 skipped (POSIX signals); `motus doctor` ready.

**Built:**
- [x] **Bridge** (`engine/lib/motus.mjs`): `benefic motus <job> --style <s>` makes `projects/<job>/motus-<style>/` in motus's own layout from Benefic's cut: footage from the camera originals (M18 face-following crop for a wider source), the BiRefNet matte (M19, replaces Apple Vision; resets at cuts), the wide view for wide styles, YuNet framing + head top from the matte, the polished voice, words on the cut clock, packed preview proxy; cached in `conform/bridge.json`. A second style of the same cut **hard-links** footage + matte from the first (6 styles prepped in ~1.5 min each instead of a 25-minute matte each).
- [x] **Matte streams 3 frames at a time** (`engine/py/matte.py`): byte-identical output to the old all-in-memory loop, any length fits (a whole 1080x1920 reel overflowed RAM/VRAM before); 556 ms/frame on the 3070.
- [x] **The vendored CLI on the job**: validate, stills (posters + sheets), studio, wait/ack, render (`--range a,b`), `deliver` → `exports/<job>-<style>.mp4` measured by Benefic (1080x1920, -14 ±1 LUFS, true peak ≤ -1) and the export stage marked done.
- [x] **Evidence**: `benefic capture` (page screenshots + phrase rectangles), `benefic logo` into the motus project's assets.
- [x] **Engines** (`engine/lib/engines.mjs`, `benefic engines`): whole-edit engines `benefic` and `motus:<style>`, one or several per reel (several = one version each); a queue ("motus for the next 5 reels"), a default; tools on/off (gsap, hyperframes, three, matte, transitions, reframe, clips) that block what needs them with the fix. The edit loop walks motus steps (`motus-prep … motus-deliver`, `@<style>` when several).
- [x] Style picker: the motus skill asks; wide-source styles fall back to the 9:16 picture on the user's portrait take (motus's own fallback, noted in project.json).

**Measured (2026-11-29, `_test-raw`, 106.68 s):** Ribbon Depth full plan (21 scenes, audit warnings fixed), every sheet looked at, full render 304 s → delivered 1080x1920, 2667 frames, -14.1 LUFS, -2.3 dBTP; `engine/test/m20-test.mjs` 27/27. The other 6 styles (Editorial Proof 47 scenes, Ember Brief 27, Night Class 25, Open Canvas 31, Prop Room 45, Seamline 31): valid plans, sheets reviewed and fixed, 0-20 s renders at -14.5…-14.6 LUFS, true peak -1.6…-2.9; key numbers vs each style's `research/`: caption baselines match in all, cadence matches in Night Class / Editorial Proof / Prop Room / Seamline; scene lengths run longer where the take is slower (193 wpm vs 266) and longer than the styles' 25-90 s fit. Findings: Seamline needs the maker's own product footage (`benefic fetch`) to look like itself; the `_test-raw` cut leaves a 2.07 s pause at 57.5 s (cut stage).

## 2c-bis. M21 Studio rebuild + several videos at once: ✅ built (2026-11-29)
- [x] **The VideoHub look** (tokens, shell, pills, cards, toast, review grid: VideoHub MIT, credited; icons vendored in `engine/studio/ui/vendor/videohub/`): 64 px rail (Films / Now / Renders / the last video, badges), top bar (video title block, render-slot chip, Claude pill → drawer with its question card and the edit loop step by step), light toasts and tooltips, a downbar when the server stops answering, `?` help.
- [x] **Pages**: Films (a card per video: poster, status in words, open notes, format, length, steps, next step, exports; search, filters, tests toggle), Now (working / waiting for you / Claude's turn / renders / finished), Renders (one queue, side-by-side setting, machine slots held, history, stop / again).
- [x] **Review page** (`#/review/<job>`, old `#<job>` links redirect): VideoHub's `.rv2` grid with two persisted splitters (double-click resets) and "⋯" row-fit; tool rail (note pin, pen, arrow, box, circle, text, marker, eraser, 5 colours × 3 widths, undo, clear); click-the-picture quick note box (270 px, Enter saves, Shift+Enter, Esc, Space / arrows on an empty box); compare live vs rendered (side by side, wipe with a handle, difference ×4 brightness); transport (round play, ±5 s, frames, `m:ss.cc · frame N`, typed time in 7 forms with G, speeds, J/K/L shuttle incl. reverse, I/O range with frames + seconds, loop, zoom slider + All + follow, mute, fullscreen); timeline with 128 px row headers, colour bars, M/S on the sound rows, rows fold to 14 px, 24 px ruler with frame ticks, yellow range band, flagged playhead, hover line, merged note markers by status, overview bar; side panel with pinned Send to Claude; VideoHub keys.
- [x] **Several videos at once**: machine locks across processes (`engine/lib/lock.mjs`: GPU slot for every Python model run, render slots at command entry, dead holders taken over, re-entrant; `benefic locks`); the Studio's one render queue for every job (persisted, re-queued after a restart, 409 for a second render of a video, cancel kills the tree, `parallel` setting); one global event stream; `/api/overview`, posters; `benefic batch a b --go`; `studio_wait_any` (MCP) for reviewing several videos.
- **Measured:** `engine/test/m21-test.mjs` 36/36 (two processes never share a 1-slot lock, crashed holder taken over, two videos queue, cancel queued/running, wait-any wakes on the right job, every page renders with no console errors, typed timecode forms, quick box, drawing saved into the note picture, compare, splitters, keys, drawer). Seen live: the Renders page showed the command-line motus render holding `render#0`.
- Not built (later): edit by deleting words, removed-parts lane, export button, command box, agent drafts, cleanup page, shortcut rebinding (blueprint §4.2 items 7-8).

## 2c-ter. M22 Footage moves + B-roll + hook: ✅ built (2026-11-29)
- [x] **Moves** (`engine/lib/moves.mjs`, gfx.json `moves`): punch-in (snaps), push (eases 0.6 s), slow drift, anchored on the face; one zoompan filter shared by the preview composite and the export, the same crop maths in the Studio canvas; `benefic moves <job> --suggest` puts punch-ins on jump cuts. Checks: scale ≤ 1.35, punch ≥ 0.8 s, ≤ 1.5 punches/min, no overlap, never inside a matte window.
- [x] **B-roll rendered** (gfx.json `inserts` / beat-map `broll`): full or split, conformed to `gfx/broll/<id>.mp4` (speed ≥ 0.7× or looped, cover crop, brightness/saturation matched to the speaker; the export reuses the preview's applied numbers at the delivery size); split re-frames the face (y0); speaker on screen ≥ 65 %.
- [x] Graphic / mode switches within 0.3 s of a cut snap onto it (reported); **hook** template (2 lines, on screen from frame 0).
- **Measured:** `engine/test/m22-test.mjs` 15/15 (zoompan = shared crop maths within 8 levels, planted bad moves refused, punch/insert/hook seen in the composite). Export of `_m15-gfx` with 2 moves, a split insert and the hook: video/audio/length/decode OK, looks like the approved preview: mean difference 2.61 (threshold 8); every cut frame-exact (28/28) against the preview made from the same timeline. Found + fixed on the way: the export check compared against `cut-mix.mp4` even when it was older than the graphics (9.40 before the fix: it now takes the newest preview). Found: the `_m15-gfx` test job shares `cut.mp4` / `cut-polished.mp4` with `_test-raw` by hard links, and `_test-raw` was re-cut later (2670 frames vs its own 2667-frame timeline), so its previews after 1:10 are 1-2 frames off its timeline: a fixture problem, not the engine.

## 2c-quater. M23 Finishing + legibility: ✅ built (2026-11-29)
- [x] **Finishing looks** (`engine/lib/finish.mjs`, presets in `engine/gfx/finish-core.js`): grain, halation, glow, chromatic aberration, scan lines, lens, light leak in the grade pass; grade.json `"finish": "tutorial" | "film" | "vhs" | "soft" | "dream"` or per-effect amounts. One ffmpeg graph for the grade preview and the export, amounts scaled to the frame; measured before → after in grade-report.md. Studio Grade tab: preset buttons + sliders, live approximation (CA + lens after Save & render). Found + fixed: ffmpeg negotiated YUV for `blend` when the output was yuv420p (screen ran on the chroma: magenta wash); blend inputs are pinned to planar RGB.
- [x] **Legibility** (`engine/lib/legibility.mjs`): every caption phrase measured on the finished picture (letters vs what touches them, WCAG ratio, 85th percentile); under minContrast + 0.5 → a scrim (token box, opacity solved for 4.5:1), captions re-rendered, re-composited, measured again; under 3:1 fails the stage; scrims remembered for rebuilds. Graphic text on the picture measured too (warnings).
- [x] **Stacked captions** (`"look": "stacked"`): small line + big line 2.69× revealed 0.5 s later, fitted to the width, key word in the serif emphasis font.
- [x] **SFX by meaning**: 19 keyword rows covering every role of the Digital Empire pack (notify, question, tick, glass, heartbeat, page, paper, zap, funny, bell, computer, scroll, shutter, switch, boom, ding, money, error, glitch); `kinds: ["*"]`.
- **Measured:** `engine/test/m23-test.mjs` 15/15. Tutorial recipe on the real take: fine detail 4.2 → 17.4 (grain), scan-line ripple 0.12 → 8.4, red/blue edge offset 0 → 3 px, edges change 2.3× more than the centre (lens); preview 540p vs export 1080p graph at one size: detail 17.40 vs 17.11, ripple 8.43 vs 8.30, CA -3 vs -3, brightness 64.8 vs 64.1. Grey uncaptioned look on `_m15-gfx`: worst caption 1.13:1 → 9 scrims → min 3.82:1, median 4.91:1, none under 3:1; rebuild reuses the captions. The job's own highlight look: 5 phrases 2.3:1 → scrims → min 3.28:1. Graphic text found low (real, seen on the sheet): grey sub-lines on white cards 1.95:1, thin white words over the wallpaper 1.9-2.9:1. Also fixed: a headless browser profile still locked by Windows crashed the process on cleanup (cdp.mjs).

## 2c-quinquies. M24 Graphics library: ✅ built (2026-11-29)
- [x] **Library templates** (`presets/default/templates/`, usable by name, tokens only): charts `chart-line` (draws itself, value dot + end pill), `chart-area`, `chart-bars` (grow + count up, biggest in the accent), `chart-race` (bars re-sort, seeded), `funnel`; `checklist` (ticks on the words), `before-after` (cards or wipe), `versus` (VS badge); real-interface kits with generic icons, no logos: `ig-notifications` (stack / pile), `doc-scroll` (Google-Doc-like, marker sweep), `notion-page` (callout / todo / bullet / quote / heading blocks typed in), `phone-save` (Reel with the save tap + "Saved" toast); `emoji-pop` (system emoji, overshoot).
- [x] **Entrances** `"params": { "entrance": "blur" | "scatter" }` on any text template (wraps MG.tpl; landed styles cleared so the hold frame is the template's own).
- [x] **HyperFrames blocks imported**: `hf-mk-specs-list`, `hf-split-flap-board` (ported by hand), `hf-lt-accent-underline`. Not imported: `mk-line-graph` (the importer refuses any script containing "http://" and its SVG namespace string trips it; `chart-line` covers it; allowing the w3.org namespace in `hfimport.mjs` would let it in).
- [x] check-page: a number with a thousands comma ("10,000") is one number on screen and in the words (it never matched before).
- **Measured:** `engine/test/m24-test.mjs` 171/171 (re-run by the main session): 27/27 graphics clean in 9:16 and 27/27 in 16:9 (check-page, the build's seek order, a stricter 6-time forward/backward DOM + pixel pass, entrances, no hard-coded colours or network in the 16 library files); all 54 stills looked at (fixes: text shrunk below readable, race label over a bar, overlays too tall beside the face, emoji out of the safe area, tucked notifications showing through, Notion overflow, specs list over footage, phone too small in a 9:16 split, GSAP block DOM on a backward seek). m16 85/85, m17 69/69. Every job's graphics re-render once on the next build (templates.js / gfx.css / runtime.js changed).

## 2c-sexies. M26 Editorial engine: ✅ built (2026-11-29)
- [x] **Audit** (`engine/lib/editorial.mjs`, `benefic audit <job> [--strict]` → audit-report.md + plan/audit.json): every graphic beat has a reason from a fixed vocabulary (explain / demonstrate / evidence / example / simplify / curiosity / emphasis / momentum / memory) + score 1-5, `left_alone` face stretches with a why; errors: missing reason/score, nothing new in the first 3 s, speaker visible < 65 %; warnings: a gap > 5 s in the first 30 s, the same template within 150 s, 3 in a row in one state, > 40 % text-led, speaker < 70 %, score/treatment mismatch. Full-screen graphics and full B-roll hide the speaker, splits don't; punch-ins count as changes.
- [x] **Face-scored takes** (`engine/lib/takes.mjs`, in `benefic cut --suggest`, off with `--no-face-takes`): every retake of a line scored on eyes open through the words (eye-patch edge energy + dark-pupil share around the YuNet eye points, with the M15 closed-eye detector) and head on the lens; a take with a blink loses to a clean one even when it is not the last; the reason is in the segment why, cut-candidates.md and cut-review.md. facescan.py decodes only the needed ranges (faster for M15 too, identical output). No new model.
- [x] **Clip mining** (`clips.mjs`): hard gates (opens mid-thought / back-reference / low coherence → left out; sensitive → needs a yes first; promo / dated offer → left out), both lists in clips-report.md, `--make` refuses them without `--force`; hook-to-front recorded per clip and applied in the child's cut plan.
- [x] **Deliverables** (`engine/lib/deliver.mjs`, `benefic deliver <job> [--downloads]`): with-music + without-music masters (-14 LUFS, measured), a phone copy under 30 MB, copy to Downloads (phone copy only: Downloads is on C:).
- **Measured:** `engine/test/m26-test.mjs` 24/24 (re-run by the main session). Planted bad plan: 4 errors + 7 warnings (first change 6.5 s, template 3×, 60 % text-led, speaker 40 %, missing reasons, score-2 full screen); good plan 0/0; `_m15-gfx`'s real plan 18 errors → 0 once given reasons + scores. Real blink on `_test-raw`: the kept last take L076 (eyes shut frames 8331-8339, score 40) loses to L075 (clean, 100); synthetic blink (7 painted frames): openness 2.30 → 0.52, clean 100 beats blink 65 though earlier. Deliverables from a 313 MB export: -14 / -14 LUFS, phone copy 27.9 MB, music correlation 0.148 with / -0.002 without. `edit-test` 13/13, `m15-test` 21/21. Policy: when no take is clean, the best score wins (changed 2 lines on the long take; one line in `chooseTake` to keep the last instead).

## 2c-septies. M27 Process + token diet + optional services: ✅ built (2026-11-29)
- [x] **CLAUDE.md as a router**: 23,302 → 4,233 bytes (82 % less loaded at the start of every session). The command table moved word for word to `docs/COMMANDS.md` (one section per command, plus `layout` and `presets`); `benefic help` = one line per command, `benefic help <command>` = that section + its flags (`engine/lib/help.mjs`). The old file is kept in `docs/planning/CLAUDE-before-M27.md`.
- [x] **`benefic brief <job>`** (`engine/lib/brief.mjs`): the job in ≤ 15 plain lines, only what differs from the defaults: next step and who does it, setup changes, skipped / stale stages, `choices.json` changes (ready for M29), open typed edits (`review/edits.json`, ready for M29) and notes with id / tag / target / words / picture, global rules, services on, a long-recording warning. `--short` = one state line. On `_test-raw` it is 487 bytes instead of the 5,177 bytes of the four files it replaces (91 % less).
- [x] **studio_wait diet**: the long how-to-fix text goes once per job per session, then one line (1,147 → 535 chars for a follow-up); every answer ends with `STATE` (from `brief --short`).
- [x] **Optional services** (`engine/lib/services.mjs`): elevenlabs, assemblyai, groq, pexels; all off by default; switches in `profile.json` "services" (job `project.json` overrides, a flag overrides both); keys only from env vars (never printed or written); on without a key = WhisperX with the reason; a failed cloud call = WhisperX, no retry; cost gate over $0.25 (`--yes-spend`, passed through `edit --go`); `benefic services`, `benefic doctor` rows, Studio **Settings** page (`#/settings`, `ui/settings.js`). Wired into `benefic transcribe` now (groq/pexels switches are ready for M25 / style).
- [x] **`presets/RULES.md`** (rules for every style; printed by brief; bake tracks it and STYLE.md files); **`benefic frames`** (≤ 2 fps, ≤ 100 frames, 20 a sheet, source time burnt in); **long-recording gate** (≥ 20 min: the loop stops at `long-recording`, Claude asks clips or `--long-edit`); skills edit / studio / transcribe point at brief, STATE and services; tutorial 15 (Settings).
- **Measured:** `engine/test/m27-test.mjs` 42/42 (no command reference lost, help for all 36 commands, brief contents + size, planted notes / choices / edit / rule, long-recording question, studio_wait once + STATE through the real MCP server, services default / fallback / cost gate / no key values, real `benefic transcribe` falls back with the reason and the gate stops before upload without leaving the stage "running", doctor rows, Settings page switches profile.json with no console errors, frame budget). Not measured: the whole-session token count of a full edit (the plan's "≥ 40 % fewer" target). The always-loaded and per-gate reads above are measured instead.

## 2c-octies. M28 Styles gallery: pick before anything starts: ✅ built (2026-11-29)
- [x] **Style cards** in `presets/<style>/preset.json` "card" (kind, aspect, blurb, line to say, tags, cues, needs, lends, mixConflicts, settings[] for M29, pace + paceNote); motus cards in `engine/lib/styles.mjs` (vendored code untouched). `engine/gfx/styles-core.js` (shared by the Studio and the engine): 24 tags, the Help me pick scorer (3 per tag + up to 3 for words, −2 for the wrong shape, the generic default −0.25), `MIX_PARTS`.
- [x] **8 s samples on the user's own footage** (`benefic library`, kinds `sample` / `motusclip`): a Benefic style = 8 s of `_m15-gfx` graded + finished by the style (LUT + finish), its captions on the real words, its tag card and a cards graphic in its own tokens; 16:9 styles = the same take centred over a blurred copy (no real 16:9 footage of the user exists; the `_m24-16x9` fixture is a stretched vertical video); a motus style = 8 s of its own render of `_test-raw`. 20 samples, all 8.0 s.
- [x] **Recommendation**: `benefic styles <job> [--suggest]` → `suggest.json` (the engine's keyword draft from the first 60 s, never a style the job's footage can't meet: special inputs, B-roll); `--recommend a,b --why` = Claude's pick. **Mixing**: `--mix captions=B,...` on `benefic preset` / `benefic edit` → project.json "mix", applied in `stageSettings` after the style chain, before the job's own files; only parts the lender's card lends.
- [x] **Studio**: **Styles** page (`#/styles`: tabs short / long / captions / all, 120 ms hover → one sample at a time, badges with reasons, Help me pick, details with "not reproduced yet" + mixing) and **New edit** (`#/new`: make a video or pick a waiting one; `#/new/<job>`: drop footage → streamed into the inbox (never replaces a file; media only) → `benefic prep` in the render queue → the steps tick → the recommendation banner with "Heard" + recommended cards first → **Use this style** sets up `benefic edit` and pushes `{type: style}` to Claude's inbox). Rail: New, Styles. `benefic prep`, tutorial 16.
- **Measured:** `engine/test/m28-test.mjs` 37/37 (catalog + cards, every sample present and 8 s, samples differ from the default by PSNR 23.7 / 27.6 dB, Help me pick on text and ticks, wrong-shape penalty, suggest never picks unmet needs, Claude's override, mixing refusals, a mixed style (the explainer's captions on the job's style) re-plans and renders through `benefic gfx` with its captions phrased the lender's way, the loop's style step carries the mix, New edit makes a job, uploads (refuses a replace and non-media), Styles page cards / single hover / Help me pick / details, New edit recommendation + "Use this style" → edit.json + studio_wait through the real MCP server, no console errors). Seen: fitted-stacked's taller captions on `_m15-gfx` collide with B07 (the graphics check stops it: right); `_m15-gfx` places a caption over the forehead around 0:33 even without a mix (an older placement issue, not M28).

## 2c-nonies. M29 Guided Studio: steer before render: ✅ built (2026-11-30)
- [x] **Guide tab** on the review page (`engine/studio/ui/guide.js`, engine `engine/lib/guide.mjs`, routes `/api/job/<job>/guide*`): Style → Rough cut → Hook → Look → Visuals → Preview → Export, each opening on Claude's pick; Next / Back / "Use Claude's picks for the rest"; a video picked in New edit opens on it. Choices go into the job's own files + `choices.json` (claude vs user; `benefic brief` prints only what differs). Next with no change writes nothing else (byte-identical plans = the same edit as `benefic edit --go`). "Build my preview" leaves only the review as a gate and tells Claude through studio_wait.
- [x] **Rough cut**: the 8 versions (keep 0.45 / short 0.25 / tight 0.12 / tightest 0.06 s × fillers kept/taken out) worked out at once (`cutVariants`, `tightenSegment`: never inside a word); click a word to take it out, a grey word to put it back; plays live from the footage (no render); undo, back to Claude's cut; Next renders only a changed cut.
- [x] **Hook**: 3-5 options (Claude's `plan/hooks.json`, else an engine draft of lines you said), edit the words, Hear it, move a later line to the very start (prepended segment), 4 hook styles (block / accent / glass / serif: `templates.js` + `gfx.css` variants) with a preview over your frame.
- [x] **Look**: captions on/look/position/size (gfx.json `captions.scale`), zoom off/gentle/normal/lots (`movesLevel` → punch-ins per minute), colour look + finishing, music on + start, SFX on/quiet/off + levels, "anything else?" to Claude; library previews on your footage; named saved looks (profile.json `looks`); the same change on two videos offers "save as my rule" (profile.json + presets/RULES.md).
- [x] **Part 2** (built by a subagent, checked here): typed direct edits on stable ids (`engine/lib/edits.mjs`, `benefic edits <job> [--apply] [--check]`: caption-text on `cap-w<N>`, graphic-text, sfx-mute, remove, mix; the Studio applies, renders, then the check marks `done` only if the rebuilt output shows it, else `failed`), "what's in it" lane items with hover/click and `[` `]` jumps, notes auto-attached to the item on screen + 8 tags, "Approve + these notes" (final notes, no new review round), the Visuals step (beat options on the storyboard stills, mini player, your own file → `projects/<job>/assets/own/` as an insert covering/above/below).
- **Not built:** Faces (blur/pixelate/emoji): Benefic tracks only the main face (analysis/faces.json), so hiding other people waits for the Vlog job.
- **Measured:** `engine/test/m29-test.mjs` 31/31 and `m29b-test.mjs` 34/34 (re-run here; plus m28 37/37, m27 42/42, library 31/31, m21 36/36, studio-review 15/15, edit 13/13). Seen: the glass hook first rendered too faint over a bright wall (the frosted look can't blur footage from its own layer): now a dark translucent pill. **Incident:** an early m29 test copy hard-linked `conform/cut.mp4` / `video.mp4`; the guided re-cut writes those in place, which overwrote the shared copies in `_test-raw`, `_m15-gfx`, `_m24-16x9`, `_m24-9x16` (derived renders, not inbox). Restored by re-rendering `_test-raw`'s unchanged plan (1:46.8, verify PASS, audio re-polished); tests now never hard-link outputs. **Open:** with an insert above/below, graphics and captions are still placed for the speaker's original position (B13 lands on the moved face; the older "above" layout has the same issue).

## 2c-decies. M25 Assets + profile + brand kits: ✅ built (2026-11-30)
- [x] **Brand profile + interview** (`engine/lib/brand.mjs`, `benefic brand`): 13 questions asked one at a time and never twice (`brand.asked`), each saved at once; answers in `profile.json` "brand", colours + fonts in `profile.json` "design" (the settings layer every style reads). Fonts come from this PC (TTF/OTF/TTC name tables read directly, cached), copied into `assets/fonts` when picked; font files now add up across settings layers (a brand font never knocks out a style's own). Website scan: theme-color + CSS colours (greys and near-duplicates dropped) and logo candidates (the logo on the page, the biggest app icon, the share image). WCAG contrast checks for the pairs the graphics draw.
- [x] **Client kits** (`assets/kits/<id>/kit.json`, `benefic kit new|use`): the same questions; `project.json` "kit" layers the kit over the style for that ONE job (`stageSettings`); done graphics/review/export go stale and switching back restores them (`kitPrev`); the brief prints `BRAND client kit …`.
- [x] **Own B-roll library** (`engine/lib/broll.mjs`, `benefic broll`): index the folders once (probe + 2×2 sheet per clip, unchanged skipped, deleted marked gone), describe in batches of 10 (one Sonnet subagent per batch writes JSON, `describe --apply`), search by meaning (BM25 over description/tags/file words + synonyms; nothing forced), freshness (used lately elsewhere ranks lower, already in this job flagged); `broll use` puts `lib:<id>` on a beat.
- [x] **Asset hunt ladder** (`engine/lib/assets.mjs`, `benefic assets`): own library (good matches only) → Openverse → Wikimedia → Pexels (only if switched on with a key); 3 options per B-roll beat into `assets/found/<beat>/`, ledger `assets/assets.json` (tier, source, title, creator, licence, page), stock sites and < 480 px refused, a NEEDS A LOOK look-sheet for watermarks / wrong subjects, `--drop`, `--pick`, `--credits`. A beat's `broll.asset` may now be a job id, `lib:<id>` or a job file (`engine/lib/assetref.mjs`, used by the beat-map validator + stills and the footage inserts). Brief line `ASSETS` lists B-roll beats with no picture.
- [x] **Studio** (built by a subagent, checked here): Brand page `#/brand[/<kit>]` (the interview with pickers: colour + site swatches, fonts drawn in their own face, logo drops + site logos, folder paths; the brand-kit view: logo on light/dark, swatches + readability chips, fonts in real words, sample hook / caption / lower third; Answers list; Your B-roll: index + search), Guide Look step Brand select, Visuals step found-picture tiles + Find pictures + From your library; tutorial 18.
- **Measured:** `engine/test/m25-test.mjs` 44/44 (python.org scan: #FFD343 #3776AB + its logo; a kit turned B07 from the orange accent to the kit green on a copy while `_m15-gfx` stayed byte-identical; 5/5 script lines found the right own clip; a line the library can't answer got 3 on-subject Openverse photos), `m25b-test.mjs` 27/27, plus m29b 34/34, m29 31/31, m28 37/37, m27 42/42. A real describe run: one Sonnet agent described 6 real clips/pictures accurately from the batch file alone; search then found "bees pollinating" and "stuck in traffic". **Not tested automatically:** the Studio's website scan and Find pictures buttons (network; the same engine calls are tested in m25-test). **Open:** found stills are inserted as a still frame (no slow zoom yet); no brand watermark/end-card yet.

## 2c-undecies. M30 Reel engine pieces: ✅ built (2026-11-30)
- [x] **(1) Head metrics** (`engine/lib/head.mjs`, `benefic head`): lowest chin, highest head top, head width, x range, eye line, per-second track, fixed `lines.chin` / `lines.overhead` → `analysis/head.json`; 1st/99th percentile after a median-of-3. With the whole-reel matte the alpha gives the head top (`source: yunet + matte alpha`; 32.5 % vs the YuNet hair guess 25.1 % on the test cut, within 1–4 % of the real hair).
- [x] **(2) Caption modes v2** (`captions.mjs` rewritten): one-word, phrase 1–3, tiktok, plain 3–5, two-size, bold-stack, keyword-slot, glow-stack, ear-to-ear; the DP phrase grouper for every line break; `position: "chin"`; per-word enter / reveal; mini-markup (`|`, `*w*`, `{w}`, `+w`); `checkCoverage` (every spoken word once, in order: a FAIL in gfx). Phrase ids changed for existing jobs.
- [x] **(3) Picture slots** (`engine/lib/slots.mjs`): beat treatment `"picture"` with a slot (anchor overhead / chin / card-above / card-below, 16:9 side; single / trio / grid / screen; plain / card; `z: "behind"`); ceilings minPictureHold / maxPictureDur; the asset hunt fills `<beat>-P<k>`; captions avoid the boxes. Not in the FCPXML.
- [x] **(4) Whole-reel matte + behind layer** (`matte.mjs`, `matte.py`): BiRefNet once per cut → `analysis/matte/reel.mkv` (gray FFV1, ~12 MB/min, keyed on the cut) + `head-top.json`; ~12 min GPU per minute of cut on this PC, then free. Layer order camera → behind pictures/type → person → front graphics → captions; the cut-out follows punch-ins; the export makes full-size mattes for behind windows only. `benefic matte <job> --still <file>` = an RGBA cut-out PNG (edge colours cleaned).
- [x] **(5) Camera rules** (`moves.mjs`, a style's `moves.json` `"rules": true`): punch cycle by clip length, wide/tight alternation, +5 % word steps, blurred opener, eye/chin anchor, headroom push, jump score per join → `plan/camera.json`. Default style unchanged.
- [x] **(6) Card kit** (`engine/gfx/cards.js`, `kit.css`, `cardkit.mjs`): flip, statement, caps, payoff, type card, paper, spotlight ×8, UI card.
- [x] **(7) Board engine** (`board-core.js`, `boards.js`): top-5, list, tier, T-chart, if/then; layout tester A → B → C90 → C80 on the worst frame; ceilings maxBoardDur 40 / maxBoardItems 12. A 5-item ranking built from the real `_m15-gfx` words 188–293.
- [x] **(8) Audit style gates** (`editorial.mjs styleGates`, `benefic audit --style-gates` or `"gates": true` in a style's `audit.json`): joins hidden, holds ≥ 0.5 s, same-kind, first switch ≤ 1.5 s, text off the face, caption coverage. Real cut: 4/28 visible joins hidden without camera rules, 28/28 with them.
- [x] **(9) Held pauses + chapter card** (`cut.mjs` `holds`, gfx `CH<k>`, template `chapter`): a held pause within 0.3 s of the ask is kept whole, a longer one trimmed to the ask (measured on the words' transcript timings); a titled hold becomes a typed chapter card and overlapping graphics are trimmed around it.
- **Measured (one at a time, nothing in parallel):** m30-holds 14/14, m30-gates 12/12, m30-camera 31/31, m30-slots 53/53, m30-cards 218/218, m30-captions 38/38, m30-matte 41/41; regressions m22 15/15, m23 15/15, m24 171/171, m25 44/44, m25b 27/27, m26 24/24, m27 42/42 (after restoring the M22 moves row word for word), m28 37/37, m29 31/31, m29b 34/34, m16 85/85, m15 21/21, library 31/31. Check-page + seek order pass in 9:16 and 16:9; caption coverage exact; sheets looked at for every piece.
- **Open:** 16:9 test footage is synthetic (the portrait take over a blurred copy), so no 16:9 export test of behind layers; the Studio live view doesn't move a behind cut-out with a punch-in and doesn't draw behind slots; background blur/dim/swap still use per-beat mattes; boards in 9:16 land at C80/C90 (small labels) for this speaker; camera "< 2 s none" is bent for MUST-hide joins; no style uses the pieces yet (M31).

## 2c-duodecies. M33 Sort: recordings → RUBRIC scripts → jobs: ✅ built (2026-12-02)
The user: "a place where I drop my raw footage and raw audio; they are transcribed and matched with the scripts, then the inbox folders are made for the right ones and the scripts marked recorded; and one recording with five scripts in it gets cut into the five."
- [x] **Drop + session** (`engine/lib/sort.mjs`, `benefic sort --new`): `inbox/_drop/` (never changed) → session job `_sort-<stamp>` holding hard links (Sony `M01.XML` sidecars follow their clip) → intake (sync pairs each clip with its mic file, one long WAV over many clips or one each) → transcript with large-v3-turbo. Mic files no clip synced to are transcribed on their own (sound-only sessions work).
- [x] **Match**: every RUBRIC script (not archived; edits, Version B and all hooks included) as weighted trigrams (1/number of scripts sharing it, so the series intro "Old books, new inbox" decides nothing); ±12-token window; a run starts and ends on words its script really has, grows back over the intro up to a 1.2 s pause; runs of one script with only unmatched talk between (≤ 90 s) join, so false starts + "let me go again" stay inside the job and the cut drops them. Per script: share of its lines found, which hook was said, flags (partial < 60 %, not To record, found in several places, no hook found); To-record scripts not found; unmatched talk ≥ 15 words listed.
- [x] **Review**: `sort-report.md` + the Studio **Sort** tab (session jobs only): ▶ plays the stretch (mic WAV or proxy), move it to another script or leave it out (re-match at once, coverage drops show a wrong pick), "Make the jobs" → studio_wait `sort`.
- [x] **Apply** (`--apply`, only after the user's yes): one job per script named by its RUBRIC id (`<id>-take2` if taken: inbox stays read-only), pieces by stream copy (picture ±1.5 s, mic ±4 s so intake re-syncs them), `script.txt` for the cut's take finder (picked version, the hook actually said, others as `#` lines), `project.json "script"`; scripts → Recorded with a stamp through the running RUBRIC app (`POST /api/state`, rev-checked) or its state.json; ledger so a later `--new` skips sorted files; applying twice is refused.
- **Measured:** `engine/test/m33-sort-test.mjs` 32/32: Piper reads three To-record scripts (a false start, chatter) into one 4:52 mic WAV over two camera clips (camera 3 s late, quieter, noisy): 3/3 found, 94/95/80 %, one span each, the second script's other hook noticed, span A starts on the hook (7.08 s vs 7.0 s), the restaurant span on clip 2; picks honoured; 3 jobs with pieces + script.txt; RUBRIC copy marked (file path) and the real state.json untouched; ledger; double apply refused; a made job intakes with a strong sync and its cut keeps the full take over the false start. App path: a second RUBRIC instance (port 50019, a data copy) marked a script through `/api/state`. Studio: Sort tab renders, plays, reassigns (2 % + CHECKs on a wrong pick), no console errors (fixed a timeline crash on jobs with no cut).
- **Open:** not tried on a real Sony + Audacity session yet; a script read far off the page (heavy ad-lib) matches less (coverage flags it); the Films page shows `_sort-` sessions like jobs.

## 2c-terdecies. M34–M37 RUBRIC Scripts + RUBRIC Storyboards: ✅ built (2026-12-02)
The user: "incorporate Benefic with both RUBRIC Scripts and RUBRIC Storyboards". One loop: script (Scripts) → plan board (Storyboards, before filming) → record → sort (M33) → edit → review in the Studio **and** Storyboards, synced → export + social copy → posted (Scripts + Films). The user chose: Storyboards = plan before filming; review notes in both places, kept in sync. Full plan: the session log 2026-12-02 (31d). Neither RUBRIC app's code is changed: Benefic calls their APIs (Scripts :50011 `GET /api/data`, `POST /api/state {rev,state}`; Storyboards :5303 `/api/projects/:id`, comments API, `import-video.mjs`). Convention: Storyboards project id = script id. Tests only on temp copies (`BENEFIC_RUBRIC_*`, new `BENEFIC_STORYBOARDS_DIR/_URL`).

| # | Milestone | In short | Done when |
|---|---|---|---|
| M34 ✅ 2026-12-02 | Script link: one status everywhere | `engine/lib/rubric.mjs` (loadRubric + markRecorded moved out of sort.mjs → `setStage(ids, recorded/edited/posted)` with stamps, rev/409 retry, state.json fallback); `benefic script <job> --link <id> [--version]`; review approved / export PASS → **edited**, Films Mark posted → **posted** (and back), posted in Scripts shows on the card; Films card script chip (title, version, hook, "Post …" tag); review page Script panel (text, hook, lines said); `exports/<job>-caption.txt` beside the social copy | temp Scripts data: export → edited, posted ↔ edited with stamps, stale rev retried, app-down fallback; card screenshot |
| M35 ✅ 2026-12-02 | Script cues drive the edit | `[SHOW: …]`, `[FOOTNOTE n: say "…"]`, `references[].onscreen` parsed and aligned to the transcript (sort's matcher) → beat-map draft entries (`why: "script cue"`), judged as usual; validator CHECK for an unplaced cue | the cues of book-twelve-month-lease (copy) land on the right words; an unplaced cue is flagged |
| M36 ✅ 2026-12-02 | Storyboard plan before filming | `engine/lib/storyboards.mjs` finds the board (id = script id or `project.json "storyboard"`; HTTP, else the folder; `settings.json "rubricStoryboards"`); each shot (caption, bullets, still) mapped to the words → beats (still as B-roll/reference, caption as overlay); unmatched shots listed; Studio "Board" strip above the cut; no board = no change | 3-shot fixture board maps to beats, unmatched listed, strip screenshot; no-board beat map unchanged |
| M37 ✅ 2026-12-02 | Review in both places, synced | each review render → Storyboards (`import-video.mjs`, shots = beats with stable ids, comments kept); Storyboards comments (video t/x/y, overall) → Studio notes (`source: storyboards`) and to Claude via studio_wait; fixed/approved in the Studio → `applied` there, and back; text edits last-write-wins; sync on open, after each render, 20 s poll at the review gate | temp Storyboards server: pin a comment → Studio note → fix → applied there; reverse; re-import keeps comments |

## 2c-quattuordecies. M38–M43 from Artem Novitckii's four guides (agreed 2026-12-02: in this order, M38 first; all six ✅ 2026-12-02)
The user pasted four guides: "Claude + Internet Archive" (retro launch video), "6 editing skills", "Build your own editing
studio" and "The Vibe Editing Guide". The user's instruction: build what Benefic is missing, and leave anything where
Benefic's way is already better. Start with the retro one, because retro B-roll will help the user's edits.

**Already in Benefic, so not rebuilt:**
- Studio option cards, compare (side by side, wipe), notes → rules (hard rule 4 + `benefic bake`).
- Rough cut → visuals → review gates, word timings, dead air cut by loudness.
- -14 LUFS master, `benefic brief` (Benefic's handoff), editable graphics sources, contact sheets.
- Explainer, split, ranking and storytelling-type styles (presets).
- Palmier MCP (Benefic exports to Resolve), Groq (local transcription is the default).
- The hands-free demo cursor: not useful for editing.

| # | Milestone | In short | Done when |
|---|---|---|---|
| M38 ✅ 2026-12-02 | Retro archive footage | `benefic retro`: script lines → filmable ideas → archive.org search (Prelinger and other collections, public domain first) → labelled frame sheet (1A, 1B, 1C…) → the user's picks → only the needed seconds pulled. Each clip stays inside its shot and is cropped of black bars, filled and subject-aware cropped (9:16 by default), with no original sound and small subtitles. Delivers a rough cut, clean clips, and a shot list with licences and the credit line. Clean clips can go into the B-roll library with their licence. | the guide's sample script runs end to end; every pick is its exact frame; the contact sheet has no bars or black; a no-licence film never reaches the cut |
| M39 ✅ | Archive footage inside edits | the asset ladder gets an **archive** tier for B-roll beats: video clips, public domain only, 3 frames per beat on the look-sheet. A picked clip lands on the beat as a conformed cutaway. The Studio Visuals step can pick it. | a beat-map B-roll beat gets a retro clip that previews = exports |
| M40 ✅ | Trial reels | one approved cut → 3 genuinely different looks (three styles), each a version with its own export and social copy, grouped on its Films card for Instagram trial reels | 3 exports from one cut, all checked |
| M41 ✅ | Names glossary | `profile.json` glossary + per-job `glossary.txt`: given to the transcriber, corrected after, and caption spelling checked against it | a planted misheard name is fixed in transcript and captions |
| M42 ✅ | Instagram safe-zone check | export sheet with Instagram's UI marked in red (top 220 px, bottom 420 px, right-hand buttons); captions or cards inside it are flagged, and the social copy is checked too | a planted caption under the buttons fails |
| M43 ✅ | Creator study from many reels | `benefic style <name> --from <folder>`: every reel measured, majority + exceptions, the first 3 s studied on their own, "3 things that make it different", STYLE.md "Standing rules" with dates | a 5-reel folder gives one style with its exceptions listed |

## 2d. M21–M26 (agreed 2026-11-29: in this order, after M20, one at a time)
From the user's requests (tensaikunai UI, several videos at once) and the gap audit (`docs/05-GAP-AUDIT.md`, every lead re-checked against the code before it is built).

| # | Milestone | Key features | Done when |
|---|---|---|---|
| M21 ✅ (§2c-bis) | Studio rebuild + several videos at once | the Studio rebuilt in the Videohub / SnippStudio interface (design tokens, layout, components, shortcuts: blueprint from the UI study); compare (side/wipe/difference vs the last version), loop range, timecode box, watch only the changes; edit by deleting words, removed-parts lane with reasons + raw toggle; export button; command box; cleanup (recycle, never delete); **backend for several jobs at once**: job list + switching, a render/GPU queue with a lock (one GPU-heavy step at a time, others wait), per-job state and progress, low priority | the user edits two jobs side by side in the Studio while a third renders, nothing collides; the UI matches the blueprint |
| M22 ✅ (§2c-ter) | Footage moves + B-roll | punch-ins and slow drift on the speaker (scale key on the reframe crop, auto from emphasis words / jump cuts, capped); B-roll rendered (over / split, conformed: retime, grade toward the speaker, focus crop; QA speaker on screen ≥ 65 %); graphic/mode switches snapped onto real cuts + checked; hook block rendered from the clip hooks + first-1.5 s QA | a jump-cut take gets punch-ins and B-roll that preview = export, measured |
| M23 ✅ (§2c-quater) | Finishing + legibility | finishing looks (grain, halation/glow, chromatic aberration, scan lines, lens, light leak) in the grade pass; caption/graphic contrast measured on the real frame + auto scrim; stacked captions; SFX auto-pick by meaning (notify, question, clock, glass…) | the tutorial's finishing recipe reproduced and measured; no caption under 3:1 |
| M24 ✅ (§2c-quinquies) | Graphics library | charts (line/area/bars/count-race), checklist, before/after, versus, funnel, real-interface kits (IG notifications, Doc, Notion, phone save), the best HyperFrames blocks imported, blur/scatter entrances, emoji pops | each new graphic passes check-page + seek order in 9:16 and 16:9 |
| M25 | Assets + profile | personal B-roll library (index once, search by meaning, freshness), real-asset retrieval with a tier ladder + ledger + watermark checks, B-roll search by query, creator profile interview (brand, fonts, logo, derived tokens) | a script line finds the user's own clip; the pack looks use the user's brand |
| M26 ✅ (§2c-sexies) | Editorial engine | decision-engine checks (why + score, intro density, variety, speaker visible share), face-scored take choice, clip-mining gates + lists + auto hook, with/without-music + phone deliverables | the audit flags a planted bad plan; takes with blinks lose to clean ones |

## 2e. M27–M32 from the Edit Studio pack (proposed 2026-11-29, waiting for the user's go)
From Ajené Pinnock's AI Editor Package ("EDIT STUDIO"). Full plan, the new two-route process, token rules and optional services: `docs/06-EDIT-STUDIO-PLAN.md`; study notes in `docs/planning/edit-studio-study/`. Proposed order: M27 → M28 → M29 → M25 (revised) → M30 → M31 → M32.

| # | Milestone | In short |
|---|---|---|
| M27 ✅ (§2c-septies) | Process + token diet + optional services | CLAUDE.md as a ~4 KB router, `benefic help`, `benefic brief`, `profile.json` "services" switches (local default, env-var keys, cost gate), `presets/RULES.md`, frame budgets |
| M28 ✅ (§2c-octies) | Styles gallery: pick before anything starts | style metadata in preset.json, an 8 s sample loop per style on the user's footage, Styles page + Help me pick + Claude recommends, New edit page, mixing two styles |
| M29 ✅ (§2c-nonies) | Guided Studio: steer before render | pre-filled stages (cut by clicking words with 4 tightness levels, hook options, look panel + saved looks, 3 visual options per moment, faces), what's-in-it lanes, note tags, typed edits on stable ids, approve with last notes |
| M25 ✅ (§2c-decies) | Assets + profile + brand kits | profile interview, brand-kit page, client kits per job, own B-roll library, asset hunt ladder + ledger, logo fetch |
| M30 ✅ (§2c-undecies) | Reel engine pieces | head metrics, caption modes v2 + DP grouper, picture slots, whole-reel matte, camera rules, card kit, board engine, audit style gates, held pauses + chapter card |
| M31 | New styles | logo-spotlight, below-head / overhead explainer, tiktok, glow-stack, flip-cards, ranking boards, line-by-line, cinematic-type, ear-to-ear, minimal YouTube, tips-breakdown (+ a second wave) |
| M32 | Versions + more handoffs | trial versions from word ranges, batch clip review, Premiere xmeml + CapCut package, render-segment splice |

## 2f. M44 rea-video: shot-by-shot breakdowns (proposed 2026-12-11; go from Matthew 2026-12-12, task BE11; built 2026-12-12)
Source: [JuneYaooo/rea-video](https://github.com/JuneYaooo/rea-video) (Apache-2.0, Python ≥ 3.10 + ffmpeg, ~18k stars, last push 2026-12-11). It reverse-engineers a video shot by shot: filmed vs AI vs coded/3D per shot, cuts and pacing, camera moves, lighting setups, colour, captions with timings (SRT/ASS) and styling, stickers/PiP, voice (human/AI), music (AI or library + BPM), SFX hits. Output: `report.html`/PDF for people and **VIDEO.md** (open layered format) for agents. An optional video-capable model (Gemini/Doubao) adds per-shot prompts; it works without one.

Why for Benefic: it measures far more than `benefic style --from` (M43) does today (lighting, camera moves, SFX hits, shot types), and VIDEO.md is a ready-made format for "make it like this reel".

| Step | What | Done when |
|---|---|---|
| M44a | Install pinned rea-video into the engine venv on Z: (never C:), check `ffmpeg` + Python; vision model OFF by default behind the M27 `services` cost gate (env-var key only) | `rea-video` runs offline on the headset demo clip |
| M44b | `benefic breakdown <video\|url>`: runs rea-video, stores the report + VIDEO.md under `.cache/breakdowns/<id>/`, links it from the Films/Studio page | one reel gives a report and a VIDEO.md in the job |
| M44c | VIDEO.md → Benefic: map shots, cuts, captions (SRT/ASS), music BPM and SFX hits into `benefic style` drafts and the beat map, so M43's creator study can use rea-video's measurements instead of / alongside its own | a 5-reel folder (e.g. the Chase Chappell reels) gives a style with lighting + camera + SFX rules it didn't have before |
| M44d | Compare against our own sampler on the same reels; keep whichever is more accurate per field; write the result in this section | a side-by-side table for 3 reels |
| M44e | Credit: Apache-2.0 NOTICE kept, entry in `docs/CREDITS.md` | CREDITS lists rea-video with its licence |

Risks: it moves fast (pin the version); the vision-model route costs money and sends frames to a third party (off unless asked); its remake plans target MiniMax/AI generation, which Benefic doesn't do (ignore that half).

**Status 2026-12-12 (BE11):**
- **Licence: Apache-2.0, confirmed** (GitHub API `license.spdx_id`, LICENSE + NOTICE "Copyright 2026 JuneYaooo" in the repo). Compatible with the planned MIT release as long as LICENSE + NOTICE stay with the vendored copy; we don't modify it. One dependency (`videomd`) and the downloaded model weights (BandIt v2 is CC BY-SA 4.0 per rea-video's docs) still need their own check before a public release: listed in `docs/CREDITS.md`.
- **M44a ✅ 2026-12-12.** Pinned clone `engine/vendor/rea-video` @ `79840bd` (v0.1.0, 2026-12-11). Own venv `engine/py/.venv-rea` (not the engine venv: keeps torch/whisperx/onnxruntime pins safe), pins in `engine/py/requirements-rea.txt`. Two fixes needed on this machine: onnxruntime 1.32 segfaults on import → pinned 1.20.1; anaconda's Python can't verify the ASR model host → `SSL_CERT_FILE` = certifi. Models in `engine/py/models/rea-video`, rea memory in `.cache/rea-video/home`. Runs offline (no VLM) — tested on the Dgj84PGzm13 reel, not the headset demo clip. Vision model: only `--vlm --yes-spend`, keys only from env; without it every VLM variable is blanked for the child. Not added to `services.mjs` (m27 test asserts exactly 4 services); the gate lives in `breakdown.mjs`, the price per call is `profile.json breakdown.vlmUsdPerCall` (unset = "price unknown", never guessed).
- **M44b ✅ 2026-12-12 (Studio link open).** `benefic breakdown <video|url>` → `.cache/breakdowns/<id>/` (rea's VIDEO.md, report.html, storyboard + Benefic's SHOTLIST.md / shotlist.json / benefic-map.json); `--job` copies the shot list to `projects/<job>/breakdowns/`. Speed: 5-7 min a 1-2 min reel on CPU. **Open:** a link on the Films/Studio page (server/UI are shared files; left for a separate small change).
- **M44c ✅ engine side, 2026-12-12.** `benefic breakdown <folder> --style <name>`: lighting, shot sizes, camera, transitions, SFX and music by share of shot time → a `<!-- rea:start -->` block in `presets/<name>/STYLE.md` + `reference/rea-study.json`, with draft rules (never written as standing rules). Run on 5 Chase Chappell reels: there is no `chasechappell` preset yet, so it went to `.cache/breakdowns/_studies/chasechappell/STUDY.md` (DfSj8X7yc6B, DfXlEZLyTkt, DgpvjjPxR7r, DgsavBlxbhE, Dgu787sSDH5; 150 shots; ~3-6 min a reel). Draft rules it gave, not yet checked against the storyboards: light soft, frame left, warm (30 % of shot time, the biggest share); medium close-up 75 %; camera fixed 47 %, push-in 16 %, pan 12 %; cuts 86 %, jump 8 %, flash 3 %; ~0 SFX candidates a minute; no music bed in 3 of 5. M43 alone had none of light / camera / shot size / transitions. Making the preset (`benefic style chasechappell --from <folder>`, WhisperX on GPU) is the user's call. **Open:** the beat map does not read `benefic-map.json` yet (SFX hits, BPM): beatmap.mjs is a shared file under BE1 fixes.
- **M44d ✅ 2026-12-12** (3 reels; ours = `style.mjs measureVideo` with the reel's WhisperX words):

| Field | Dgj84PGzm13 (112 s, talking head + doodle cards) | DfSj8X7yc6B (44 s, green-screen speaker over B-roll) | DfXlEZLyTkt (54 s) | Keep |
|---|---|---|---|---|
| Cuts (ours / rea / within 0.2 s) | 34 / 34 / 33 | 43 / 45 / 43 | 43 / 41 / 40 | either: they agree to ±2; each missed one real cut on reel 1 (looked: ours missed 108.0 s, rea missed the 70.67 s card change). Keep ours (also cross-checked by scdet) and use rea's per-shot data on top |
| Cuts/min, median shot | 18.3 / 18.3; 2.47 / 2.17 s | 59.2 / 62.0; 0.67 / 0.67 s | 48.0 / 45.8; 0.90 / 0.90 s | either |
| Captions | ours: found, y 0.75; rea: 55 subtitle cues + SRT/ASS with times | ours: found, y 0.36; rea: none (small captions are there in some shots: looked) | ours: y 0.28; rea: 28 cues | ours for found/position; rea for timings + SRT (OCR spelling rough) |
| Music | ours: unsure; rea: no | unsure / no | unsure / no | rea (ours says unsure when pauses are short) |
| SFX/min | ours: unsure; rea: 60.7 candidates | unsure / 1.4 | unsure / 0 | rea, as candidates only (reel 1's 60/min is clearly too many: text pops counted) |
| Light, framing, camera | ours: none (luma, warmth only) | none | none | rea per shot (warm soft frontal, medium close-up, fixed on reel 1 matches the frames). **Not** rea's whole-video look line: it only covers shots it calls "filmed", which on reel 1 was one collage insert |
| Made with (live / AI / 3D) | rea: "AI video" on the phone talking head | "AI video" on most shots | – | neither: wrong without a vision model; shown with "?" only |
| Time | ~1 min | ~1 min | ~1 min | rea 5-7 min a reel |

- **M44e ✅ 2026-12-12.** `docs/CREDITS.md` started (rea-video, its models, videomd); vendored LICENSE + NOTICE untouched.

## 2g. Short Form Academy brain B10 + B13 (approved by Matthew 2026-12-12; built 2026-12-12)

The brain's milestones live in `BRAINS/short-form-academy/_meta/milestones.md`; these two land in Benefic. Map: `docs/SFA-BRAIN.md`.

- **B10 Benefic gaps ✅ 2026-12-12.** editing §2 (10 components) and §11 (signature style) in SFA-BRAIN.md and the beatmap / graphics / review skills. New `benefic audit` warnings (never fail; `"sfa": false` or `"sfaOff": [...]` per style): `sfa-rehook`, `sfa-naked`, `sfa-split`, `sfa-colours`, `sfa-fonts` (`engine/lib/editorial.mjs`). Hook check in every `benefic qa` (`engine/lib/hookcheck.mjs`; opener phrases read from the brain at run time, never copied into the engine). On `_test-k2-panel` the audit fires `sfa-naked` and `sfa-split` (73 % kallaway panel). Test: `engine/test/b10-b13-test.mjs`.
- **B13 Posting and analytics ✅ 2026-12-12.** Post kit beside every `-social.mp4` (`<name>-post.md` + `<name>-cover.jpg`; checklist from `docs/POST-KIT.md`; `engine/lib/postkit.mjs`). `benefic posted <job> --views … ` → one proposed rule change in `review/rule-proposals.md`, never applied (`engine/lib/posted.mjs`). RUBRIC Scripts reads brain growth.md §2–§3 for idea choice.
- **Public release (MIT) note:** the engine holds thresholds with brain tags only; course wording sits in `docs/SFA-BRAIN.md`, `docs/POST-KIT.md` and the skills (excluded or rewritten in the release). Without the brain the hook check skips openers and the post kit uses a neutral checklist.

## 2h. Motion + timing toolkit (M45–M53), proposed 2026-12-13; M45–M50 built 2026-12-13
Source: four repos from Artem Novitckii's "motion designer" reel (`EDITOR\REFERENCE\reels\Dgw_REyM9Op\SUMMARY.md`; Matthew 2026-12-13: "incorporate these into Benefic, milestones one by one"). Read on GitHub 2026-12-13 (`gh api`: metadata, licence, file tree, README, SKILL.md, the main scripts); nothing installed or cloned. Its fifth tool (WhisperX) is already the transcribe stage. Purpose: feed Kallaway round 2 (`presets/kallaway/BUILD-PLAN.md` K7–K12) with measured motion defaults, a motion meter and an automatic replica check, and give the beat map real music hits.

**What each repo really is (claims checked):**
- **[Leonxlnx/cinetic](https://github.com/Leonxlnx/cinetic)** (MIT; 1.8k stars; v2.0.0 2026-11-29, pushed 2026-12-13; CI + evals). A Claude skill that directs 16:9 product launch films in **Remotion** (React), with a library of 192 motion pieces, motion recipes with frame numbers at 30 fps, a Mixkit/incompetech sound catalogue, and `frames.mjs motion`/`check`: **ffmpeg-only** per-frame measurement of pops, dead stops, hard starts, stepping, stillness and settle tails (typical: tail ~9.5 f, still share ~6.9 %). "Trailer-quality" is its own claim; the engineering is real. It is a launch-film maker, not a talking-head editor. Remotion is not open source: free only for individuals and companies of up to 3 people (cinetic's README says so), so running the kit for Remora work likely needs a paid company licence.
- **[NiazMorshed2007/reanimate](https://github.com/NiazMorshed2007/reanimate)** (MIT; 3.8k stars; last commit 2026-10-31; 14 open issues, two open PRs fixing ffmpeg on Windows). "Copies any video frame by frame" is **overstated**: it clones **web** animations (a live page, or a screen recording / gif of one) into web code, then films the clone in headless Chromium and compares (pixelmatch mismatch + an "activity curve" for timing, auto-aligned; pass = timing within 80 ms). From a video it only extracts frames; the agent reads them. Element tracks and easing fits (`easing.ts`: delay, duration, overshoot, best named ease by RMSE) come from the DOM, so they exist for our own HTML graphics, not for a reel. Needs Bun + Playwright (~250 MB), "Windows untested" (and currently broken on Windows).
- **[Tejashmakwana/motionmaxxing](https://github.com/Tejashmakwana/motionmaxxing)** (Apache-2.0 with NOTICE; 2.2k stars; one release drop 2026-10-06, no commits since, "early release"). Not a tool that "fixes timing" on its own: a launch-film directing skill (HyperFrames/GSAP) whose value is **measured motion data**: duration/travel tables by property and beat role from ~4,300 moves in 53 recreated pro moments, 12 fitted eases (`crashIn`, `snapSettle`, `softLand`, `whip`, `accelExit`… with default frame counts) in `runtime/motion.js`, word-cadence rules, and render gates (`look.py`, `lint.mjs`). Its own docs call `library/moments.jsonl` "model-decoded: unverified". It bundles GSAP 3.12.5 (same licence hold as our L1) and calls ElevenLabs/Codex image generation (paid/optional: not used). Some "never ship" rules (counters, chip lists, typed headlines) contradict the Kallaway look: take the numbers, not the taste list.
- **[librosa/librosa](https://github.com/librosa/librosa)** (ISC; 10k stars; 1.0.1 2026-11-12, 1.1.0rc0 2026-12-07; active). The standard Python music-analysis library: onset strength/detection, `beat_track` (dynamic programming), tempo, PLP (local tempo), spectral features. CPU only, no keys. Deps: numba/llvmlite, numpy ≥ 2.3, scipy, scikit-learn, soundfile, soxr (engine venv: Python 3.11, numpy 2.4.6, torch 2.8 pinned: check numba's numpy support before touching it). **Benefic today** uses neither librosa nor aubio: `engine/lib/musicbeats.mjs` is its own JS (log-energy flux on full + low band, comb-filter tempo search, kick-energy downbeat, bar drops, confidence), constant tempo only, no per-hit onset list; 5 of its lines match Motion-Graphic-AI-Employee (no licence: BP2 "?").

**What they add that Benefic doesn't have:** graphics eases are 6 generic curves (`engine/gfx/runtime.js` `MG.ease`; kw-scene camera uses `inout`/`out5`) with no measured defaults; check-page + seek order (M15/M16/M24) check layout and determinism, never motion quality (dead holds, pops, tails, events per minute); the K3 ref-1 replica is judged by eye on a side-by-side still; `benefic audit` counts beats per time (M26/B10), not motion inside a graphic; the beat grid has no onsets, no tempo drift, no per-beat strength.

**Route chosen per repo:** motionmaxxing → reference + a small Apache-2.0 port of the ease maths (no GSAP). cinetic → reference + our own ffmpeg motion meter (its MIT `motion` idea; no Remotion). reanimate → take the idea (activity-curve compare, easing fit), write our own in Node built-ins (no Bun/Playwright: Benefic's renderer already makes deterministic frames). librosa → own pinned venv, spike first, keep whichever beat grid measures better. Rejected: vendoring any of the three skills whole (two need runtimes Benefic avoids, Bun and Remotion; the third bundles GSAP and paid voice/image calls).

| # | What | Done when | Tokens (est.) | Depends on | Licence note |
|---|---|---|---|---|---|
| M45 ✅ 2026-12-13 | **Motion defaults reference.** `.claude/skills/graphics/reference/motion-defaults.md`: our own condensed tables from motionmaxxing (duration + travel by property and beat role, landing vs leaving curve shares, word cadence 2–12 f, "arrive from oversize", one spring per film) and cinetic's motion recipes (tails, log-space zooms, no dead holds), each row with its source; a "Kallaway overrides" column left empty for K7. Graphics skill links it in the K3 section. | every K8 recipe name and K9 move in BUILD-PLAN has a default duration + ease row with its source; skill links it; `docs/CREDITS.md` lists both repos | ~50k | none | numbers are facts; our own wording. Apache-2.0 NOTICE line for motionmaxxing, MIT credit for cinetic. MIT-release OK |
| M46 ✅ 2026-12-13 | **Measured eases in the runtime.** Add the 12 named eases + default frame counts to `MG.ease` (`engine/gfx/runtime.js`, rewritten from motionmaxxing `runtime/motion.js` maths, file header: "ported, changed"); kw-scene entrances/camera can name them (`ease: "softLand"`); old names unchanged. | `k3-kallaway-kit-test` + seek-order + m24 tests pass; a script samples each ease and its % of travel at 10/25/50 % of time matches motionmaxxing's shape table within 3 points; a strip of 4 eases rendered and looked at | ~70k | M45 | Apache-2.0 port: keep NOTICE text in CREDITS + per-file "changed" note. No GSAP needed (pure functions). MIT-release OK |
| M47 ✅ 2026-12-13 | **Motion meter `benefic motion <video\|job> [--range a-b] [--crop]`** (`engine/lib/motion.mjs`, ffmpeg + Node only): low-res grey frames → per-cell change per frame → cuts, pops, dead stops, hard starts, stepping, still runs, settle tails, moving-event count per minute, camera-move guess (whole-frame shift); `motion.json` + a 1600×500 strip PNG. Also runs on a folder (K7). | on the 3 M44d reels cut counts agree with M44d ±2; a planted 20-frame freeze and a 1-frame pop in a test clip are both found at the right frame; the coupons reel's panels get numbers; (review S2, 2026-12-13) a line moving over flat colour is not a camera pan, a pan over a frozen pattern is | ~110k | none | our code from cinetic's idea (MIT, credit). No GPU, no install |
| M48 ✅ 2026-12-13 | **Motion gates (the engine K11 configures).** `benefic audit --style-gates` / `benefic qa` read M47 on each rendered graphic layer (one .mov per graphic exists): dead hold > 15 f inside a graphic, still share, pops on data (overshoot on counters), events/min band, ≥ 1 camera move per panel over 4 s; bands from `presets/<style>/audit.json` (kallaway band from K7; until then cinetic's typicals as WARN only). | a planted bad graphic (frozen 1 s, popping counter) FAILs with times; a clean K3 test scene passes; coupons edit gets a readout per panel; m30-gates + b10 tests still pass; (review S1/S6, 2026-12-13) a graphic that settles and holds into its tail passes, and gates on with nothing rendered FAIL "nothing measured" | ~80k | M47 (+ K7 for the Kallaway numbers) | own code. MIT-release OK |
| M49 ✅ 2026-12-13 | **Ease fit from footage `benefic motion --track <crop> --range a-b`.** Follow the moving element in a reference reel (bbox/centroid of the changing area per frame), turn it into a value series, fit it to the M46 eases: delay, duration, overshoot, best two eases with error (reanimate `easing.ts` idea, on video instead of the DOM). | on our own rendered test graphic with known eases: right ease in the top 2 and duration ±1 f for ≥ 8 of 10 moves; then 3 Kallaway moves measured and written into M45's override column | ~110k | M46, M47 | idea from reanimate (MIT, credit); own code |
| M50 ✅ 2026-12-13 | **Replica check `benefic replica <ref> --range a-b --crop … --job <job> --beat <id>`.** Reanimate's verify loop for our graphics: render the beat at the reference's fps/crop, compare activity curves (auto-aligned; timing error per event) + blurred pixel mismatch, side-by-side + diff contact sheet, rounds kept (max 5, then report what still fails and why). | the K3 ref-1 replica gets a timing-error number instead of an eyeball; an element delayed 150 ms on purpose FAILs (limit 80 ms); sheets looked at; (review S7, 2026-12-13) a whole graphic 400 ms off FAILs the offset check; video inside the reference is masked (`--mask`, or found automatically when it is a compact box) | ~140k | M47, M49 | idea from reanimate (MIT, credit); no pixelmatch/Playwright dependency (own diff, our renderer). MIT-release OK |
| M51 ✅ 2026-12-13 | **librosa beat-grid spike.** Done: librosa 1.0.1 in `engine/py/.venv-audio` (Python 3.14, 421 MB), measured on 5 synthetic + 10 real tracks (table below); engine now takes tempo, beats, onsets from librosa and downbeats from Benefic's kick method on librosa's beats, JS finder as the no-venv fallback (`profile.json "beats"`). Follow-up same day: octave guard (librosa ~2x / ~0.5x the JS tempo → both readings scored by F against the strong hits, better kept): the soft piano now 71.94 (was 143.88), but the synthetic trap 140 then read 70 (half time; margin 0.62 vs 0.58). Review fix S4 (2026-12-13): the guard first asks whether the beats the slower reading drops carry an onset (≥ 70 % within ±25 ms → faster wins; trap 100 %, piano 49 %), else the F-score: trap 140 and piano 72 both right, in the m51 test (20/20). S3: librosa's grid is extended to both ends on onsets (first/last beat within 70 ms of truth on a track starting at 0 s). Planned as: Own venv `engine/py/.venv-audio` (pinned librosa 1.0.1 + deps; size measured, expected a few hundred MB, cap 1 GB, all on Z:), `engine/py/beats.py` → the `beatGrid` JSON shape + onsets with strength, PLP tempo curve, beat strength. Compare with `musicbeats.mjs` on 10 local tracks and hand-tapped beats on 3. | a table here: BPM agreement, beat-phase error (ms), downbeat hits, run time; Matthew picks per field (keep JS / use librosa / both) | ~60k | none | ISC (MIT-compatible), pip-installed (link-only). Replacing the 5 unlicensed lines in musicbeats.mjs would also close that BP2 "?" |
| M52 ✅ 2026-12-13 | **Music hits in the beat map.** Done: hits + drops on candidates, `"snap": "onset"` (7 graphics on the test fixture land 1.5–4.5 ms from an independently measured onset, 1 frame = 40 ms), sound keeps them on their hits and moves SFX onto hits (`sfx.onHits`; a moved cue louder than the voice there is turned down to 1 dB under it, re-measured; if 12 dB is not enough because other cues make the spot loud, the move is undone: on the fixture S11 goes back next to the S12 riser, and with the riser muted stays on its hit at -8.1 dB), Studio MUSIC lane draws hits, reference reel BPM read; `engine/test/m52-hits-test.mjs` 19/19 (m51 test 16/16 incl. the soft piano). Planned as: `benefic plan --suggest` lists strong onsets + drops near each candidate in beatmap-words.md; `timed.music.snap: "onset"` lets an entrance land on a hit, not only the grid; `sound.mjs` "graphics still on the beat" checks onsets too; a reference reel's BPM from M44 `benefic-map.json` is read (the M44c open item). | on a job with music: hits listed; a snapped graphic lands within 1 frame of its onset (measured); sound check passes; m44 + sound tests pass | ~80k | M51 | own code |
| M53 | **(held) cinetic as an outside tool for 16:9 launch films.** Only if Matthew wants Remora promo films: install cinetic in its own folder (not the engine), render one test film. | Matthew's yes on the Remotion licence first (Remora likely > 3 people = paid company licence → `--yes-spend`-level decision) | ~150k+ | Matthew | cinetic MIT, **Remotion licence not open source**: never in the public release; Mixkit audio link-only |

**Order recommended:** M45 → M46 → M47 (these three unblock K8 recipes and K9 moves, and give K7 its measuring tool) → M48 (K11) → M49 → M50 (proves K8 recipes against K7's frame ranges) → M51 → M52 (beat map) → M53 only on request. M51 can run any time in parallel (separate files). Total M45–M52 ≈ 700k tokens.

### M51 result (2026-12-13, `node engine/test/m51-compare.mjs`, sheet `.cache/tmp/m51/sheet.png` looked at; table re-run 2026-12-13 after the review fixes S3 + S4: grid extended to both ends, octave guard asks the mid-beats; FINDER_VERSION m51-4)
How it was judged, listen-free: 5 synthetic tracks with exact truth (house 128, hip-hop 86, trap 140, a drift 96→104, soft piano 72); 10 real tracks from `assets/music` judged against a reference neither finder made (own spectral flux, checked against the synthetic truth: 8–14 ms early): a constant grid fitted to its peaks (beat F, phase), a click-track cross-correlation (lag; ~-12 ms = on time given that bias), the share of beats on a hit, and section entries (a beat ≥ 4 dB louder) landing on bar 1 (25 % = chance). Not hand-tapped by ear: the sheet was checked by eye for FPS, Call Me, trap and nightfall. Times include ~2 s Python start-up and ran with other jobs on the CPU (cached once per track).

Each cell: JS / librosa / engine (per-field winners).

| Track | BPM (ref) | beat F ±70 ms | phase ms | click lag ms | beats on a hit | downbeats | onsets F | time s |
|---|---|---|---|---|---|---|---|---|
| synth house-128 | 128 ✓ / 127.98 ✓ / 127.98 ✓ (truth 128) | 0.989 / 1 / 1 | -4.3 / -4.4 / -4.4 | – | – | F 1 / 0 / 1 | 0.672 / 0.997 / 0.997 | 0.1 / 3.8 / 4.0 |
| synth hiphop-86 | 86 ✓ / 86 ✓ / 86 ✓ (truth 86) | 0.992 / 1 / 1 | -4.3 / -0.5 / -0.5 | – | – | F 0.966 / 1 / 1 | 0.8 / 0.957 / 0.957 | 0.1 / 3.8 / 3.9 |
| synth trap-140 | 70 ✗ / 140 ✓ / 140 ✓ (truth 140) | 0 / 1 / 1 |  / 1.4 / 1.4 | – | – | F 0 / 1 / 1 | 0.701 / 0.997 / 0.997 | 0.1 / 3.9 / 3.9 |
| synth drift-96-104 | 96.8 ✗ / 99.91 ✓ / 99.91 ✓ (truth 100) | 0.426 / 1 / 1 | 1.2 / -1.1 / -1.1 | – | – | F 0.364 / 0 / 1 | 0.877 / 0.996 / 0.996 | 0.1 / 3.8 / 3.9 |
| synth piano-72 | 72 ✓ / 143.88 ✗ / 71.94 ✓ (truth 72) | 0.99 / 0.667 / 1 | 1.5 / 5.1 / 5.1 | – | – | F 0.96 / 0.684 / 1 | 0.521 / 0.742 / 0.742 | 0.1 / 3.8 / 3.8 |
| M.I.A. - Paper Planes Instrumental | 86 (86) / 171.99 (172.01) / 86 (86) | 1 / 0.989 / 0.99 | 15.9 / 18.9 / 23.8 | -5.8 / -17.4 / -17.4 | 0.901 / 0.91 / 0.927 | entries on bar 1: 1/1 / 1/29 / 1/1 | 0.568 / 0.877 / 0.877 | 0.4 / 5.7 / 5.9 |
| Drake - First Person Shooter (Instrume | 82 (82.02) / 82.29 (82.02) / 82.29 (82.02) | 0 / 0.513 / 0.513 |  / 14.4 / 14.4 | -11.6 / -17.4 / -17.4 | 0.485 / 0.668 / 0.668 | entries on bar 1: 2/8 / 1/6 / 1/6 | 0.439 / 0.956 / 0.956 | 0.4 / 6.0 / 6.4 |
| Steve Lacy - Dark Red (Instrumental) | 86 (85.98) / 85.97 (85.99) / 85.97 (85.99) | 1 / 0.947 / 0.947 | 5.3 / 9.6 / 9.6 | -11.6 / -17.4 / -17.4 | 0.9 / 0.973 / 0.973 | entries on bar 1: 2/2 / 0/2 / 2/2 | 0.893 / 0.945 / 0.945 | 0.3 / 5.1 / 5.4 |
| Metro Boomin - Space Cadet (Instrument | 109 (109.01) / 109 (109.01) / 109 (109.01) | 1 / 0.874 / 0.874 | 4.5 / 4.7 / 4.7 | -11.6 / -17.4 / -17.4 | 0.659 / 0.836 / 0.836 | entries on bar 1: 14/34 / 14/32 / 14/32 | 0.504 / 0.959 / 0.959 | 0.3 / 5.5 / 5.9 |
| Empire of the Sun - Walking on a Dream | 127 (126.99) / 127 (126.99) / 127 (126.99) | 1 / 0.994 / 0.994 | 21.9 / 18.7 / 18.7 | -17.4 / -17.4 / -17.4 | 0.99 / 1 / 1 | entries on bar 1: 0/1 / 1/1 / 1/1 | 0.722 / 0.983 / 0.983 | 0.3 / 5.5 / 5.8 |
| synthwave goose - blade runner 2049 (1 | 116 (116) / 115.85 (116.01) / 115.85 (116.01) | 1 / 0.474 / 0.474 | 43.7 / 13.7 / 13.7 | -40.6 / -17.4 / -17.4 | 0.601 / 0.771 / 0.771 | entries on bar 1: 0/2 / 0/1 / 1/1 | 0.482 / 0.615 / 0.615 | 0.4 / 6.0 / 6.7 |
| Call Me (Slowed) | 83 (83.01) / 110.68 (110.66) / 110.68 (110.66) | 0 / 0.694 / 0.694 |  / 8.1 / 8.1 | -98.7 / -17.4 / -17.4 | 0.297 / 0.985 / 0.985 | entries on bar 1: 0/0 / 2/2 / 2/2 | 0.526 / 0.815 / 0.815 | 0.3 / 5.4 / 5.5 |
| Hand Covers Bruise (HD) - From the Sou | 97.5 (95.03) / 115.92 (112.52) / 115.92 (112.52) | 0.227 / 0.475 / 0.475 | 0 / 10.1 / 10.1 | -87.1 / -23.2 / -23.2 | 0.613 / 0.78 / 0.78 | entries on bar 1: 8/33 / 11/31 / 10/31 | 0.545 / 0.682 / 0.682 | 0.4 / 6.2 / 6.8 |
| Billy Idol - Eyes Without A Face - (In | 71.5 (71.49) / 114.44 (114.41) / 114.44 (114.41) | 0 / 0.288 / 0.288 |  / 20.8 / 20.8 | -11.6 / -17.4 / -17.4 | 0.522 / 0.837 / 0.837 | entries on bar 1: 0/0 / 5/21 / 5/21 | 0.662 / 0.713 / 0.713 | 0.5 / 7.1 / 7.0 |
| nightfall-future-bass-music-228100 | 100 (100) / 99.99 (100.01) / 99.99 (100.01) | 0 / 0 / 0 |  /  /  | -5.8 / -17.4 / -17.4 | 0.675 / 0.825 / 0.825 | entries on bar 1: 37/44 / 26/32 / 26/32 | 0.589 / 0.931 / 0.931 | 0.3 / 4.8 / 5.4 |

**Per field (Matthew can override in `profile.json "beats".fields`):**
- **Tempo → librosa** (+ halve above 150 BPM): right on 4/5 synthetic (JS 3/5: half-time trap, drift); on real tracks both agree on 6, and where they split (Call Me Slowed 83 vs 110.7, Billy Idol 71.5 vs 114.4) librosa's beats sit on hits 98 % / 84 % vs JS 30 % / 52 %. Librosa alone doubles the soft piano (144 vs 72); the octave guard fixes it, and since review fix S4 keeps the trap at 140 (table above, engine column).
- **Beats → librosa**: never collapses (JS F = 0 on trap, FPS, Call Me, Billy Idol; 0.43 on the drift); JS's fixed grid is a little tighter on steady produced tracks (F 1.0 vs 0.87–0.99). Latency measured and removed: librosa was 22–30 ms late on the synthetic truth (`LAG = 0.025` in beats.py).
- **Downbeats → JS kick method on librosa's beats** (engine column): synthetic F 0.97–1 except the piano (0.68); librosa's own phase pick failed house and drift (F 0). Real tracks: section entries on bar 1 48 % (engine) vs 51 % (JS) vs 39 % (librosa alone): weak evidence, unverified by ear.
- **Onsets → librosa**: synthetic F 0.74–0.997 vs JS 0.52–0.88; against the neutral reference 0.62–0.98 vs 0.44–0.89.
- **Speed → JS** (0.1–5 s vs 5–27 s a track); librosa's cost is paid once per track (cache).
- **Licence (BP2):** the 5 lines in `musicbeats.mjs` that match Motion-Graphic-AI-Employee (flux on full + low band, comb-filter tempo search) are **still there** as the no-venv fallback (`beatGridJs`), so the BP2 "?" stays open: rewrite those lines or drop the fallback before a public release. New code (librosa wrapper, onset picker, `downbeatsOn`, hits) is our own.

**Risks:** motionmaxxing's numbers come from launch films, not talking-head reels: K7's Kallaway measurements override them per style. reanimate and motionmaxxing look unmaintained (no commits since Oct): we copy ideas/maths once, never depend on them. numba/llvmlite can clash with the engine venv's numpy/torch pins: hence a separate venv. No GPU, no paid service in M45–M52.

**Built (2026-12-13, Matthew: "do all the milestones and make sure it's good"):**
- **M45 ✅** `.claude/skills/graphics/reference/motion-defaults.md`: duration/travel by property and role, landing vs leaving shares, the 12 eases with shapes + frames, cadence/stagger/holds, overshoot (one spring a film), arrive from oversize, tails + dead-hold numbers, camera sizes; all 16 K8 recipe / K9 move names with a default duration + ease + source and an empty Kallaway override column. Linked from the graphics skill (K3 section); CREDITS has motionmaxxing (Apache NOTICE), cinetic, reanimate. Test `m45-motion-defaults-test.mjs` 8/8.
- **M46 ✅** `MG.ease` + `MG.easeFrames`: the 12 measured eases (runtime.js, "ported, changed" note); kw-scene element `ease` / `enterDur` and camera keyframe `ease` take them (no `dur` → the ease's frames); old names unchanged. Test `m46-eases-test.mjs` 7/7 (every ease within 0.5 points of motionmaxxing's 10/25/50/75 % table); k3 74/74; m24 165/171, the 6 FAILs are 16:9 overlay safe/frame checks that fail the same with the eases removed (pre-existing, not M46). Review S8 traced them: audit #6 (2026-12-11, `canvasSize`) gave the 16:9 test job, which hard-linked a portrait cut, a 608×1080 canvas; the test now makes a real 960×540 cut: m24 171/171. Looked at: `.cache/tmp/m4x/m46-curves.png`, `m46-strip.jpg`.
- **M47 ✅** `benefic motion <video|job|folder>` (`engine/lib/motion.mjs`): cuts on the 3 M44d reels 34 / 43 / 43 (M44d ours 34 / 43 / 43, rea 34 / 45 / 41); planted 20-frame freeze (frame 50) and 1-frame pop (frame 90) found exactly, a planted pan found as a camera move (review S2: from 1.0 s, not 0.53 s: a camera move now needs ≥ 70 % of the textured cells to change, so testsrc2's moving line over flat colour is not a pan; m47 15/15); coupons panels measured: still 53-84 %, longest still 33-90 f, 0 camera moves (cinetic's typical film: ~7 % still), which is Matthew's "plain" note in numbers. Test `m47-motion-test.mjs` 13/13. Strips: `.cache/tmp/m4x/m47/`.
- **M48 ✅** motion gates in `benefic audit` / `benefic qa` (`motionGates()` in motion.mjs): M47 on each `gfx/<id>.mov`; readout always; with `"motionGates": true` in a style's audit.json or `audit --style-gates`: `motion-hold` (still > 0.5 s before the last 1.5 s) and `motion-pop` (spike while a number counts) are errors, `motion-still` / `motion-events` / `motion-camera` bands warn (or fail with `"level": "fail"`). Planted bad graphic FAILs at 2.52/3.72 s (holds) and 3.52 s (pop); the K3 sample passes; coupons readout: 13 holds over 6 panels. Review S1 (2026-12-13): only the part of a still run before the last 1.5 s counts and a blank lead-in is not a hold (coupons re-measured read-only: 11 holds by the old rule → 8; B03, B09 end holds and B15 dropped); S6: gates on with no rendered layer = ERROR `motion-unmeasured`. m48 16/16. kallaway's audit.json not changed: K11 sets its band (K7 suggests events FAIL < 18/min, camera 15-22/min). Tests: `m48-motion-gates-test.mjs` 10/10, m30-gates 12/12, b10-b13 17/17, qa 11/11.
- **M49 ✅** `benefic motion <video> --track x,y,w,h --range a-b`: weighted change centre/spread vs the range's first frame, fit to the 12 eases (start, frames, overshoot, error). Known moves: 9/10 right ease #1 and length ±1 f (popOver 13 f vs 15). Kallaway (override column): row fly-up softLand ~20 f @24, connector draw softInOut 10 f @24, depth group gentleIn 5 f (weak: a cascade). Test `m49-ease-fit-test.mjs` 2/2.
- **M50 ✅** `benefic replica <ref> --range a-b --crop … --job <job> --beat <id>` (`engine/lib/replica.mjs`): self check 0 ms; one element delayed 150 ms FAILs at 120 ms late (25 fps = 40 ms steps); K3 ref-1 replica now has numbers: R1 2/2 moves matched, 240 ms; R2 2/4, 120 ms; R3 3/4, median 120 / max 320 ms (all FAIL the 80 ms limit: the replica is close in layout, not in timing). **These ref-1 numbers are indicative only** (review S7): the reference plays footage inside a phone / card that its camera keeps moving, so 38-60 % of the field moves in the reference only; the media rule masks compact embedded video (proven on a planted clip) but leaves a region that big in and says NEEDS A LOOK. Review S7 also added the whole-graphic offset check (80 ms; `--offset-free` for hand-picked ranges) and `--mask`. m50 12/12. Rounds stop at 5. Test `m50-replica-test.mjs` 6/6. m27 42/42 (after folding the replica help into motion: the index had gone over 6 000 chars).

## 2i. Blog + SEO (M54–M62), proposed 2026-12-16, waiting for Matthew's go
Source: Matthew 2026-12-16: "add a blog writing feature on Benefic, turning the potential scripts into blogs I can post on the Remora Associates website; make milestones that fully incorporate https://github.com/every-app/open-seo". Plan only: nothing built, installed or bought.

**What was checked (2026-12-16):**
- **Scripts:** RUBRIC Scripts `app/data/scripts.json` holds 96 scripts, each with `keyword`, `title`, `hooks`, `body`, `caption`, `references`, `video`, `versions`. **Correction 2026-12-16:** `keyword` is the comment-trigger word ("FOLLOW", "SWIPE"), not a search keyword, so every post's search target comes from M59 (or is a judgement call until then). Benefic already reads them (`engine/lib/rubric.mjs`, M34) and, for recorded ones, has the edited transcript, beat map, storyboard stills and graphics renders.
- **Website:** remoraassociates.com is the Lovable project "Remora Retention Studio" (`918b3646-…`), synced both ways with the private GitHub repo `Remora-Associates/remora-associates-website` (Lovable's AGENTS.md: "commits you push to the connected branch sync back to Lovable"). A blog already exists: `/blog` listing + `/blog/$slug` article, content in one typed module `src/data/posts.ts` (`BlogPost`: slug, title, articleTitle, excerpt, metaDescription, author name/role/bio, image {src, thumbnail, alt}, `body` = blocks paragraph / heading 2-3 / list / image, inlines strong / link) with a test `src/data/posts.test.ts`. One post live today (a guest post). Images are Lovable `*.asset.json` files (how Lovable makes them is not yet known: M57 spikes it).
- **OpenSEO** (read on GitHub 2026-12-16): "Open source alternative to Semrush and Ahrefs", MIT, v0.1.36 (2026-12-15), very active (commits daily, ~31k stars: expect config churn, so pin the version). TypeScript, TanStack Start, Drizzle (SQLite/D1 or Postgres), built for Cloudflare Workers; a standalone Docker image `ghcr.io/every-app/open-seo-standalone` runs it locally on port 3001 (needs ≥ 4 GiB for Docker). Features: keyword research, rank tracking, competitor insights, backlinks, site audits (incl. Lighthouse, scheduled), AI visibility, local SEO, Search Console + GA4 linking. **No blog/content writing features**: it is the research + measurement half; Benefic writes. **It has an MCP server** (`/mcp`, sign-in or an API key from Settings) and its own agent skills (`.claude-plugin`). **Data costs money:** it needs a DataForSEO API key (pay-as-you-go, $1 free credit, **minimum top-up $50**); optional OpenRouter (AI), Context.dev (JS rendering), Google OAuth (Search Console). Docker 29.7.2 is installed on this PC (`Z:\Docker`).

**Route chosen:** Benefic writes and checks the post; OpenSEO (self-hosted Docker, local only, MCP into Claude Code) supplies the keyword/SERP brief before writing and rank/audit numbers after; the post reaches the site as a **pull request** on `remora-associates-website` that Matthew (or Azi) merges, which is the publish step. Rejected: hosted OpenSEO ($10/month + 28 % on every DataForSEO call, and our data on their servers); EveryApp/Cloudflare self-host (a $5/month Workers plan + more moving parts, for a tool only we use); writing posts through Lovable chat (spends Lovable credits per post, and edits are less controlled than a reviewed diff); vendoring OpenSEO into Benefic (it's a whole web app with its own runtime; keeping it an outside tool also keeps the Benefic MIT release clean).

| # | What | Done when | Tokens (est.) | Depends on | Cost / licence |
|---|---|---|---|---|---|
| M54 ✅ 2026-12-16 | **Blog draft from a script `benefic blog <script-id\|job>`** (`engine/lib/blog.mjs` + skill `.claude/skills/blog/`). Source order: the edited, exported transcript when the reel exists (what was really said), else the RUBRIC script body + chosen hook + caption + references. Claude writes a 900-1,500-word article (not a transcript dump): the hook becomes the intro, each beat a section, worked example kept, [SHOW]/[FOOTNOTE] cues become images or sources. Written in Matthew's voice (`/tone` written register), then `humanizer` + `grammar`. Every number must trace to the script's references or a named public source, else it is flagged `NEEDS A SOURCE` (never invented). Paid courses/creators never named (same rule as scripts). Output `blog/<slug>/post.json` in the site's `BlogPost` shape + `post.md` for reading. | 3 scripts (1 exported reel, 2 unrecorded) give drafts that validate against a copy of the `BlogPost` type; every figure has a source or a flag; a planted made-up stat in a test script is flagged; Matthew reads one | ~120k | none | own code, no spend |
| M55 ✅ 2026-12-16 | **Studio Blog tab + RUBRIC stage.** Draft shown in the site's look (fonts/colours from `EMAIL SYSTEMS\clients\remora-associates\brand-kit.md`), comments with stable ids like Studio notes, "Apply notes" loop; RUBRIC script gets a `blog` state (drafted / approved / PR open / live) shown on the Script tab. | a note left on a paragraph is fixed and marked done; the state shows in RUBRIC without changing the RUBRIC app's code (same rule as M34) | ~90k | M54 | own code |
| M56 ✅ 2026-12-16 | **Post images from the video.** Hero (16:9) + card thumbnail + 1-3 in-body images picked from: rendered graphics (`gfx/*.mov` frames), storyboard stills, a clean frame of Matthew; resized/compressed to web sizes, alt text written, optional "watch the reel" link to the posted video. No stock unless own library / Openverse ladder (M25) with the licence ledger. | the 3 M54 posts have images that pass size (≤ 200 KB card, ≤ 400 KB hero), every image has alt text and a source line; looked at | ~60k | M54 | own code |
| M57 ✅ 2026-12-16 | **Publish as a pull request.** Spike first: how a new image becomes a Lovable `*.asset.json` (else use `public/blog/…` paths, which the type allows as plain `src` strings). Then `benefic blog <slug> --pr`: clone the site repo to `Z:\…\.cache\site`, branch `blog/<slug>`, append the post to `src/data/posts.ts` as typed blocks, add images, run the site's own test + build (`bun`), open a **draft PR** with a preview checklist. Never merges, never pushes to the default branch. | a test post opens a draft PR whose checks pass and whose Lovable preview shows the article correctly at phone and desktop width (screenshots looked at); PR closed unmerged after the test | ~100k | M54, M56 | GitHub only, no spend. Merge = Matthew/Azi |
| M58 ◐ 2026-12-16 (no data key) | **OpenSEO self-hosted.** Pinned `open-seo-standalone` image (v0.1.36 or the then-current tag, written down) via its compose file in `Z:\TOOLS\open-seo` (Docker data on Z:), `AUTH_MODE=password`, bound to localhost only; backup script set up. DataForSEO key read from an env var by the container only (never printed). Connect its MCP server to Claude Code in the Benefic project `.mcp.json` (API-key auth). Read its agent skills before installing any. `benefic services` lists it with an on/off switch. | `docker compose logs init` says "OpenSEO initialized and ready."; the MCP lists its tools from Claude Code; one keyword lookup for "klaviyo welcome flow" returns data; spend so far logged | ~70k | **Matthew's yes to a DataForSEO account + $50 top-up** | MIT; DataForSEO pay-as-you-go. Not part of the Benefic release |
| M59 | **Keyword + SERP brief before writing.** For each script: its `keyword` (or 3 candidates from the title) → volume, difficulty, intent, top 10 results' headings and "people also ask" via the OpenSEO MCP → `blog/<slug>/brief.json`; M54 writes to the brief (target keyword in title/H1/slug/first 100 words, PAA questions answered as H2/H3, angle the top 10 miss). Cost per brief logged; a cap per run (`--max-spend`). | 3 briefs made, cost per brief measured and written here; the 3 M54 drafts redone from briefs, Matthew picks which version reads better | ~80k | M54, M58 | DataForSEO per call (measured in this milestone) |
| M60 ◐ (local checks done) | **On-page checks + site audit.** `benefic blog <slug> --check`: title ≤ 60 chars, meta 120-155, one H1, keyword placement, ≥ 2 internal links (services / other posts / book a call), image alt + size, reading grade, no `NEEDS A SOURCE` left. Then OpenSEO's site audit on remoraassociates.com: findings that need a site change (e.g. Article JSON-LD, sitemap entries for `/blog/*`, canonical tags, SPA rendering for crawlers) become one proposed site PR for Matthew, not a silent fix. | a bad test post fails each check by name; site audit run once, findings listed with a fix proposal each | ~80k | M57, M58 | DataForSEO audit calls (estimate first) |
| M61 | **Rank + AI-visibility tracking, fed back.** Each merged post's keyword goes into OpenSEO rank tracking (weekly); AI visibility for the same questions; optional Search Console link (needs Matthew's Google sign-in). `benefic blog --report` = a weekly page (position, clicks if GSC, AI mentions, per post, every number with its source + date window). Topics that rank or get cited are added to the RUBRIC shortlist as reel ideas: blog → reel loop. | report page published after 2 weekly runs with real numbers; one ranking topic lands on the shortlist | ~70k | M57 (live posts), M58 | DataForSEO tracking calls (weekly cost measured) |
| M62 | **Backlog queue.** Score all active scripts for "blog-worthy": search demand (M59, batched, capped spend), overlap with existing posts (no two posts on one keyword), whether a reel exists (images ready). Studio list sorted by score; Matthew ticks which to write; batch rule 6 applies (first post reviewed, its notes become rules). | 96 scripts scored with cost logged; duplicates flagged; Matthew picks a first batch | ~60k | M59 | DataForSEO (estimate + yes before the batch) |

**Status 2026-12-16 (Matthew: "run all the milestones that you can do right now"):**
- **M54 ✅** `engine/lib/blog.mjs` + `benefic blog` (help: `benefic help blog`, in the social section to keep the index under 6 000 chars) + skill `.claude/skills/blog`. 3 drafts in `blog/`: `open-rate-isnt-a-result` (exported reel take-open-rate, 947 words, checks pass), `the-customer-testimonial-email` (exported reel, 860 words, pass with a length WARN), `before-i-build-any-flow-i-check-this` (rt-dead-trigger, script only, **FAILs on purpose**: the script's [PROOF] line needs Matthew's real example, so the post carries NEEDS A SOURCE). Judgement calls: byline "Matthew Morris, founder of Remora Associates" with a bio taken from the site's own team.ts; **UK English** (the site itself is UK English, which beats my earlier US recommendation); search keyword per post chosen by hand. Test `m54-blog-test.mjs` 14/14 (planted made-up "73%" FAILs; the same number with a linked source passes).
- **M55 ✅** Studio Blog page (`#/blog`, turtle menu "Benefic Blog"): list with state/check/notes pills, preview in the site's look, click a paragraph → pinned note → `benefic blog <slug> --notes` / `--done`; Approve and Mark live buttons. Test `m55-blog-page-test.mjs` 5/5 against the running Studio (restarted 2026-12-16 to load it; nothing was rendering), screenshot looked at. Not done: showing the blog state inside RUBRIC Scripts itself (the app is never changed; the Blog page shows the script id instead).
- **M56 ✅** `--images`: card 1200×630 + hero 1600×900 + body pictures from `frame@<sec>` of the export (graphic panel only; `full` = with the speaker), 25-60 KB each; posts with no reel get a branded title card. The graphics stills in `gfx/stills` are each animation's FIRST frame (mostly empty), so source.md now lists export frames at 70 % through each graphic beat. All images looked at.
- **M57 ✅** `--pr` (several posts per PR, because separate PRs would all insert at the same line of posts.ts and conflict). Spike result: Lovable `*.asset.json` images live on Lovable's CDN and can't be made from git, so pictures go in `public/images/blog/<slug>/`. The first PR also adds an optional `label` to `BlogPost` (own posts say "Article" instead of the hard-coded "Guest post") and makes the posts test check unique slugs instead of exactly one post. Site vitest + vite build pass on the branch (npm install, 332 packages, in `.cache/site`). **Draft PR #1 open: https://github.com/Remora-Associates/remora-associates-website/pull/1** (open-rate-isnt-a-result + the-customer-testimonial-email). Not merged: merging publishes. Not checked yet: the Lovable preview of the branch.
- **M58 ✅ except the data key**: OpenSEO v0.1.36 (`ghcr.io/every-app/open-seo-standalone:v0.1.36`, digest pinned) in Docker at `Z:\TOOLS\open-seo`, 127.0.0.1:3001, password login (in `Z:\TOOLS\open-seo\LOCAL-LOGIN.txt`), ~1.1 GB on the Z: Docker disk, first backup in `Z:\TOOLS\open-seo-backups\2026-12-16-initial`. MCP server `openseo` added to Benefic `.mcp.json` (106 tools, API key in the user env var `OPENSEO_API_KEY`); `benefic services` lists `openseo` (off). Data calls fail with "Missing required environment variable: DATAFORSEO_API_KEY" until Matthew says yes to DataForSEO. Docker Desktop doesn't start with Windows: start it before using OpenSEO. Setup notes: `Z:\TOOLS\open-seo\SETUP-NOTES.md`.
- **M59, M61, M62 not started** (every one needs DataForSEO data = spend). **M60 half done**: the on-page checks run in `--check`/`--build`; the OpenSEO site audit waits for the key. Found while building, for the M60 site PR: no sitemap.xml and no `Sitemap:` line in robots.txt; the article page opens every link (internal too) in a new tab; the article image tag hard-codes 1615×1108.

**Order recommended:** M54 → M55 → M56 → M57 (blog works end to end with no spend) → M58 (needs the $50 yes) → M59 → M60 → M61 → M62. M58 can start any time Matthew says yes, in parallel with M55-M57. Total ≈ 730k tokens.

**Open questions for Matthew (answer before the milestone named):**
1. M54: author on the posts: "Matthew Morris, founder of Remora Associates"? Bio text? (The site's one live post is a guest's.)
2. M54: UK English for blog posts (the agency is UK-based) or US English (most clients and likely readers are US)? Recommendation: US English, since the target searches are mostly US.
3. M58: yes / no to a DataForSEO account with a $50 top-up (whose card, and a monthly ceiling).
4. M61: link Google Search Console for remoraassociates.com? (needs your Google sign-in once)

## 2j. bhairoo split teardown (M63), Matthew's go 2026-12-16

| # | Milestone | Done when | Tokens | Needs | Licence / spend |
|---|---|---|---|---|---|
| M63 ◐ 2026-12-16 | **bhairoo style: split-screen teardown reels** (Richard Bhairoo, 4 reels studied frame by frame). Engine: a style's 9:16 split height (`design.json` "split": top / face / region, `engine/lib/split.mjs`, used by the graphics composite, the export, the sheets and the Studio preview; top 0.5 = the old filter strings exactly), captions `seam: "below"`, a full graphic's `params.capY` caption spot. Preset `presets/bhairoo` (design, audit, sound, STYLE.md = the **named catalogue**: layouts, panel animation styles, text layers, endings, each with how to build it) + templates `teardown` (camera scroll / zoom over long screenshots, labelled cursors, selection box, spotlight, type-in, paste-in, shot swaps cut / fade / circle / push / fly, claim box, drift) and `teardown-end` (BEFORE / AFTER finale). | `node engine/test/m63-bhairoo-test.mjs` passes (split strings, spec, check-page, seek order, caption spots, render + composite sheet looked at); a real recording of Matthew's edited in the style | ~250k | Matthew's before / after screenshots + a talking-head take | own code, no spend |
| M63b ✅ 2026-12-16 | **Section engine + smooth motion** (after Matthew: "the motions aren't the same", then "not as smooth"). The email is a stack of sections (a PNG each, or one long PNG + `cuts`) animated by ops `move` (lift + drag, the rest reflows), `remove` (squash to lines or `style: "fade"`, `keep: [...]`), `insert`, `build` (piece by piece), `swap`; camera `follow` / `lock` (the dragged section stays pinned on screen while the email flows past) / `py`; select boxes and cursors bound to a section (`sec`), red row outline (`tone: "red"`), flat pasted pieces. **Motion blur:** opt-in `design.json` `motionBlur {samples: 6, shutter: 0.5}` or a graphic's `params.motionBlur`: 6 sub-frames over half a frame, averaged by ffmpeg premultiply → tmix → unpremultiply → select; still frames are captured once. Blender was considered and rejected (the motion is 2D UI layout, the gap was the moves and blur, not the renderer). | `node engine/test/m63-replica-r3.mjs` (his R3 f120–420 beside ours, seek check) → `.cache/tmp/m63/replica-r3.mp4`; `.cache/tmp/m63/smooth-example.mp4` = our panel alone; 12 drag frames looked at (even zoom, pinned table sharp, moving email blurred) | ~200k | – | own code |
| M63c ✅ 2026-12-17 | **House camera curve + wipe/dip** (after the camera study, Matthew: "go ahead"). `house` ease = cubic-bezier(.4,0,.2,1) (fitted to 37 of his moves) is the teardown camera default at 1.0 s; replica re-timed and re-measured: RMS per move 0.161/0.110/0.033 → 0.027/0.042/0.030; new shot entrances `wipe` (soft-edge top-down, 0.17 s) and `dip` (fade to a white card that reshapes, 0.3 s). Proof: `.cache/tmp/m63/replica-r3.mp4`, `docs/studies/bhairoo-camera/compare.png`, `.cache/tmp/ba-phorm/transitions-check.mp4`. Tests m46, m49, m63 pass. |
| M63d ✅ 2026-12-17 | **Section swaps on the house curve** (Matthew: "make it move to the new curve"). New stack op `replace` (old squashes while the new grows into its slot, `house`, 1.0 s); `insert` / `remove` and the drag `move` on `house` (drag default 0.66 → 1.0 s; replica RMS 0.028/0.036/0.029); camera keyframe `aim: "end"`; a camera following a removed section holds instead of snapping back. Fixed the Phorm video's overlapping insert + remove (the old section jumped). Phorm swaps re-measured, worst move per swap RMS 0.40/0.14/0.18/0.38/0.13 → 0.13/0.10/0.06/0.13/0.16 (camera itself 0.000 in the page test; the rest is the section deforming). Proof: `.cache/tmp/ba-phorm/before-after-sections.mp4` (old: `before-after-sections-pre-house-swaps.mp4`), `docs/studies/bhairoo-camera/compare.png`. Tests m46, m49, m63, replica r3 pass (m63 +4 checks). |

**M63 not built yet (in STYLE.md as ❌):** flow chart, VS compare, ribbon / confetti, two live mockups side by side, the curtain ground for the card-stage layout.

## 2k. Style boards in Figma → scene library → line-by-line plan (M64–M71), Matthew's go 2026-12-16 (Figma file "Remora Associates Editor"); all eight built 2026-12-16

**Built (2026-12-16):** M64 ✅ `benefic boards --stills` (bhairoo 4 reels → 59 stills, kallaway 12 → 478; sheets looked at) · M65 ✅ Figma pages "🎞 bhairoo · editing style" + "🎞 kallaway · editing style" (numbered reference boards with every still, then the 4-column table: 29 + 18 rows, piles of real stills, hero + example, notes, timing, where/why, Benefic build line; amber = GAP) · M66 ✅ `--pull` (a Figma edit, a still moved + a note rewritten, landed in scene-types.json after the diff; REST route waits for a FIGMA_TOKEN env var, the JSON-export route tested) · M67 ✅ `--library` (scene folders with design.png, keyframes.png 3x2, breakdown.md; rules files; graphics skill reads them first; GAPs: bhairoo flow chart / VS compare / ribbon, kallaway brain / calendar; kallaway 14 line roadmap has no reference) · M68 ✅ Studio Line plan page (screenshots looked at: rows, refs, library picker) + beat-map brief / draft / CHECK · M69 ✅ batch strips + gate (held render, approve, change one batch → only it resets) · M70 ✅ cue sheet + apply (8 rows → exactly 8 hits in the mix) · M71 ✅ pace (kallaway speaker-alone median 27 % vs Joseph's 28 %; events/min bands; test cut at 76 % gets pace-share WARN). Decisions: Figma is the source of truth (diff before write); batch gate on for new styles only (kallaway, bhairoo).

**Which styles have boards (2026-12-16):** bhairoo and kallaway only. The engine parts (line plan page, batch strips, cue sheet) work for every style already; only the per-style data (reference stills, Figma board, scene library, pace bands) has to be made, and only a style with reference reels can have it. Candidates: **tristanjones** (18 reels in `reference/`, worth doing), **soft-ugc** (1 reel: too few, needs 3+). The other 27 presets are our own recipes with no reference reels, so there is nothing to board: they stay as they are. To add a style: `benefic boards <style> --stills` → Claude builds the Figma page (MCP) → `--library` → `--pace` (bands need 8+ reels, else min–max) → set `audit.json` `batchGate` if wanted. About 150–250k tokens a style; waits for Matthew's go per style.

### Source and what was studied
- **Video:** Joseph ("Video Editing"), "I Trained Claude on the Most Addictive Editing Style!" (YouTube TxiP5B4TzTU, 21 min).
- **Method:** studied frame by frame on 2026-12-16.
  - The transcript came from YouTube's captions.
  - 266 sheets at 2–4 fps (`.cache/tmp/yt-TxiP5B4TzTU/`), read by 7 readers.
  - Key frames were checked at full size: `zoom/C2-766.8.png` (the table), `C2-816.6.png` (a reference entry), `D-984.png` (the planning page).
- **Skipped:** the course pitches (8:08–9:20, 13:37–14:16, 20:20 to the end).

### His process
1. **Five fundamentals:** layout, text, colours, background, shapes.
2. **17 scene types:** each one is a set of slots plus a "used when" line.
3. **20 reference reels.**
4. **A Figma file "<Style>'s Editing Style":**
   - One numbered board per reel (e.g. "01 6 Hook Power Words"), holding a still of every distinct scene in order, 7 to a row.
   - Then a table: **Type of scene | Design | Animations | When it was used**.
   - Each row holds a pile of examples from many reels, a hero still with labelled leader lines, 2 examples with 3-line captions, and "Where: … / Why: …".
5. **Claude writes the skill:**
   - `rules/design-rules.md` and `animation-rules.md`, at most 10 numbered lines each.
   - `references/NN <type>/` holding `design.png`, `keyframes.png` (3×2) and `breakdown.md` ("How it's made": scene, design, keyframes, timing such as "0.4 s pop, 1.2 s hold", built from, used when).
   - `assets/`: fonts, bg-dark, bg-light.
6. **A planning page per edit:**
   - One row per transcript line: id, time range, section tag, ▶ play.
   - Each row has a note box and a reference drop zone (Ctrl+V, drop, or "+ library").
   - Autosave, "Export .md" and "Copy my plan".
   - "Snap to A-roll + text" marks an aside; "again from the intro" marks a re-used scene.
7. **Build:**
   - Still strips per batch, approved in chat: hook, A-roll + white section, dark section, the rest.
   - Then a full silent render.
   - Then a cue sheet `Time | What happens on screen | Sound` using a small vocabulary: UI tick, thin swish, dull click, UI confirm, sci-fi whoosh, cash register, line swish, dull pop, notification.
   - Then the SFX, then the 1080p render.

### Already in Benefic (not repeated)
- Reference download and frame-by-frame study: M43, M44, `benefic frames`, and the agent sheet method used for bhairoo.
- Presets with STYLE.md and templates.
- The beat map and graphics plan, and still sheets per graphic.
- Studio notes and RUBRIC Storyboards.
- Rule-based SFX cues (M9) and motion gates (M48).
- The kallaway preset: K1–K6 built, K7–K12 round 2 (K7 2026-12-13; K8–K11 ✅ 2026-12-17: 21 scene recipes, K9 motion, K10 Remora email kit, K11 scene rules in audit/qa; 2026-12-17 fix round: story-chain, funnel, revenue-chart, chapter-list, popup + bar-compare, flow-tree, ring-3d kept in frame, per-frame pixel check in the K8 test (181/181); K12 ⏸ at the M69 batch gate (copy coupons-k12: Matthew's batch OK, then the moving render and his verdict); status in `presets/kallaway/BUILD-PLAN.md`).

### Milestones

#### M64: Scene stills per reference
- **What:** `benefic boards <style> --stills`. For every reel in `presets/<style>/reference/`, one still per distinct scene, in order, with its time and spoken word.
- **How:** cut and graphic-change detection from the M47 meter, taking a hold frame at least 0.4 s in. Writes `reference/scenes/<ref>/NN.png` plus `scenes.json`.
- **Done when:** the 4 bhairoo reels and 3 kallaway reels give one still per scene change, checked against the frame sheets: no missed scene, and no more than 10 % duplicates.
- **Tokens:** ~70k. **Needs:** none. **Licence / spend:** own code.

#### M65: Figma style board, written by Benefic
- **What:** `benefic boards <style> --figma` builds a page "<Style> editing style" in one Figma file Matthew picks.
  - One numbered board per reel ("01 <title>") with its scene stills in order, 7 to a row.
  - Then the **breakdown table** (Type of scene / Design / Animations / When it was used), pre-filled from STYLE.md and the scene types.
  - Each table row has its pile of stills from different reels, a hero still with leader-line labels, examples with 3-line captions, and "Where / Why".
- **How:** images go up with `upload_assets`; the layout is one `use_figma` script per board. MCP quota rule: batch the calls, and stop on the first quota error.
- **Done when:** the bhairoo board is built and looked at in Figma (screenshot), and every table row has at least 2 examples from different reels.
- **Tokens:** ~120k. **Needs:** Matthew picks or makes the Figma file. **Licence / spend:** Figma (existing account).

#### M66: Read the board back (Figma as the source of truth)
- **What:** `benefic boards <style> --pull`. Matthew edits the table in Figma: moves stills between rows, rewrites labels, adds rows.
- **How:** Benefic reads the board by REST (the script reads the token itself) and rewrites the style: scene types, design and animation rules, when/why. Output goes to `presets/<style>/scenes/` (the M67 shape) and STYLE.md, with a diff shown before anything is written.
- **Done when:** an edit made in Figma (a label changed, a still moved to another type) lands in the preset after the pull, with the diff shown.
- **Tokens:** ~80k. **Needs:** M65. **Licence / spend:** Figma REST.

#### M67: Scene library per style (his skill shape, in our presets)
- **What:**
  - `presets/<style>/rules/design-rules.md` and `animation-rules.md`, at most 10 numbered lines each, measured where possible.
  - `presets/<style>/scenes/NN-<type>/` holding:
    - `design.png`: the hero still.
    - `keyframes.png`: a 3×2 strip of the build.
    - `breakdown.md`: scene, design, keyframes, **timing in seconds**, built from, used when, and which template or recipe builds it in Benefic.
  - `assets/`: fonts and backgrounds.
- **For kallaway:** his 17 types mapped to our K8 recipes, plus a gap list of the types we can't build yet.
- **For bhairoo:** built from the STYLE.md catalogue.
- The graphics skill reads the scene library before writing any scene.
- **Done when:** kallaway's 17 and bhairoo's ~20 scene folders are complete, and the gap list says which types have no recipe.
- **Tokens:** ~120k. **Needs:** M64 (M66 optional). **Licence / spend:** own code.

#### M68: Line-by-line planning page in the Studio
- **What:** `#/plan/<job>`, one row per transcript line. Each row has:
  - the line id (L01), its time range and section tag, and ▶ play from the cut;
  - a note box ("What happens on screen for this line?");
  - a reference zone: Ctrl+V a screenshot, drop files, or "+ <style> library" (the M67 scene folders);
  - an "A-roll + text" toggle and "reuse scene from Lxx".
- The page autosaves to `plan/lineplan.json` and has "Export .md" and "Send to Claude".
- The beat-map step then builds from the plan. Matthew's notes win over the auto plan; unplanned lines keep the auto plan.
- **Done when:** a job is planned in the page, every planned line's note and reference reach the beat map / gfx.json, an unplanned line keeps the auto plan, and a Studio screenshot has been looked at.
- **Tokens:** ~150k. **Needs:** M67 for the library button. **Licence / spend:** own code.

#### M69: Batch still previews before the full render
- **What:** the graphics stage sends still strips in batches to the Studio, with A-roll switches marked: the hook first, then each section. Matthew marks each batch "looks right" or leaves a note before the moving graphics render. A note re-plans only that batch.
- **Done when:** a batch note changes only that batch's scenes, and rendering starts only after every batch is approved (or Matthew skips the gate).
- **Tokens:** ~60k. **Needs:** M68. **Licence / spend:** own code.

#### M70: Readable cue sheet and an event-to-sound vocabulary
- **What:** `sound/cue_sheet.md` is written before mixing, with the columns Time / What happens on screen / Sound. There is one row per graphic event, taken from the graphics specs, not guessed.
- **Vocabulary:** a per-style map in `presets/<style>/sound.json`, each entry pointing to a file in our SFX library:

  | Event | Sound |
  |---|---|
  | Text writes on | UI tick |
  | Underline draws | thin swish |
  | Something drops in | dull click |
  | Success | UI confirm |
  | Ring or big entrance | whoosh |
  | Money | cash register |
  | Line links two items | line swish |
  | Pop | dull pop |
  | Email | notification |

- Matthew edits the sheet in the Studio, and `benefic sound` applies it.
- **Done when:** the bhairoo test job's sheet lists every graphic event once with a sound, and the mix has exactly those hits.
- **Tokens:** ~70k. **Needs:** none. **Licence / spend:** own SFX library only.

#### M71: Style pace targets from the study
- **What:** shares and cadence per style, measured from the references, written to `audit.json` and checked by `benefic audit` (WARN outside the band).
  - **kallaway:** about 28 % A-roll + text against about 72 % full animation, with a new element every 0.5–1 s.
  - **bhairoo:** 0 % full face during the split, with a panel change every 0.5–2 s.
- **Done when:** both styles have measured bands, and a test cut outside the band gets the WARN.
- **Tokens:** ~40k. **Needs:** none. **Licence / spend:** own code.

### Order and decisions
- **Recommended order:** M64 → M67 (a library from what we already know) → M65 → M66 (the Figma round trip) → M68 → M69 → M70 → M71.
- M70 and M71 can run at any time. Total about 710k tokens.
- **First run:** bhairoo (4 reels, already studied), then kallaway.
- **Decisions for Matthew:**
  1. Which Figma file: a new "Benefic Style Boards" file in your drafts, or an existing one.
  2. Figma as the source of truth (edits there win over STYLE.md), or a one-way export.
  3. Whether M69's batch gate is on by default, or only for new styles.

## 3. Later / nice to have
- Clip mining from long recordings (pack `coaching-call-clips` / `youtube-clips`: score /40, story edit)
- Script writing + fact audit before filming (PDF job 1)
- Screen recording capture for "show, don't draw" moments
- Video → written content (pack `video-to-written-content`): blog posts now planned as M54–M62 (§2i); emails, LinkedIn, X threads still later
- Auto-posting to platforms
- Cloud render (HyperFrames cloud/lambda) for long videos

## 4. Risks and rules
- **Licences:** Benefic is **personal use only and will never be sold or distributed** (user decision, 2026-11-26). So the GPL-3 condition (SnippStudio) and the Remotion company-licence limits don't apply, and code from any source can be reused directly. Keep a credit note for borrowed code (e.g. rubric CC BY) in `docs/CREDITS.md` as good practice. Revisit only if that decision ever changes.
  - **Changed 2026-12-11 (Matthew):** stable versions will be released as open source (MIT) from a separate public repo, while work continues in the private repo. So borrowed code now matters again: GPL-3 code (SnippStudio) can't go into an MIT release, and every borrowed piece needs its licence checked before a public release (board project "Benefic public release", BP2). Apache-2.0 code (e.g. rea-video, M44) is fine with MIT if its NOTICE is kept.
- **Secrets:** never copy `rubric-editor\env.local`. Keys go in env vars, never in chat or files that get shared.
- **macOS-only code** in motus, the Club and the pack (Apple Vision, VideoToolbox, zsh) must be replaced, not ported as-is.
- **HyperFrames moves fast:** pin the version and check `npx hyperframes doctor` in M0.
- **Token cost:** full graphics builds are expensive (the PDF's video used ~1.4B tokens). Use draft modes, partial rebuilds and Sonnet builders.
