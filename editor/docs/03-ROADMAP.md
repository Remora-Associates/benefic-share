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

## 3. Later / nice to have
- Clip mining from long recordings (pack `coaching-call-clips` / `youtube-clips`: score /40, story edit)
- Script writing + fact audit before filming (PDF job 1)
- Screen recording capture for "show, don't draw" moments
- Video → written content (pack `video-to-written-content`)
- Auto-posting to platforms
- Cloud render (HyperFrames cloud/lambda) for long videos

## 4. Risks and rules
- **Licences:** Benefic is **personal use only and will never be sold or distributed** (user decision, 2026-11-26). So the GPL-3 condition (SnippStudio) and the Remotion company-licence limits don't apply, and code from any source can be reused directly. Keep a credit note for borrowed code (e.g. rubric CC BY) in `docs/CREDITS.md` as good practice. Revisit only if that decision ever changes.
- **Secrets:** never copy `rubric-editor\env.local`. Keys go in env vars, never in chat or files that get shared.
- **macOS-only code** in motus, the Club and the pack (Apple Vision, VideoToolbox, zsh) must be replaced, not ported as-is.
- **HyperFrames moves fast:** pin the version and check `npx hyperframes doctor` in M0.
- **Token cost:** full graphics builds are expensive (the PDF's video used ~1.4B tokens). Use draft modes, partial rebuilds and Sonnet builders.
