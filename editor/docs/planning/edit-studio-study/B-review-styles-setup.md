# Edit Studio study B: review, styles gallery, setup, APIs, bonuses

Study of Ajené Pinnock's "AI Editor Package" (pack version `2026.11.01.1303`), read only. No pack code was run.
Pack root: `Z:\Remora Associates\CLAUDE CODE\OS SYSTEM\EDITOR\Ajené Pinnock\EDIT STUDIO\` (shortened below to `PACK\`).
Skills are in `PACK\AI-Editor-Package\skills\<name>\` (shortened to `skills\<name>\`) and `PACK\Waitlist-Bonuses\skills\<name>\`.

Short version: the pack's review app is a simpler version of Benefic's Studio. The ideas worth taking are the **"what's in it" lane of
every added edit with notes attached to it**, **note tags**, **apply-my-notes-to-the-rest-of-the-batch**, the **styles gallery with
"Help me pick"**, and the **brand-kit page + one-profile fill**. Benefic already does the transcription better: WhisperX large-v3
on the GPU beats the pack's local whisper.cpp `small`.

---

## 1. Edit Review (`skills\edit-review\`)

### 1.1 Parts and sizes
| File | Bytes | Role |
|---|---|---|
| `SKILL.md` | 8,742 | The flow Claude follows for every edit started from the chat (single or batch) |
| `app\server.js` | 19,314 | Node HTTP server with no dependencies, `127.0.0.1:4190` |
| `app\public\v2\index.html / v2.js / v2.css` | 7.8k / 53.5k / 20k | The review page (also embedded in Edit Studio's Preview stage via `?embed=1&base=/rv&id=&v=`) |
| `scripts\register_review.py` | 16,408 | Register a preview, `--status`, `--reply`, `--mark-final` |
| `scripts\review_wait.py` | 9,118 | Background listener that wakes Claude |
| `scripts\start_review.sh` | 3,757 | Starts the server if it isn't running, checks the port really is Edit Review, can make a Desktop launcher if asked |

### 1.2 Flow (SKILL.md)
1. Build the edit exactly as the style says, but render a **preview**: 720p H.264 at about 3 Mbps with AAC 128k (1280x720,
   720x1280, or 720x900 for 4:5), same fps. Every re-render after notes is built from a **720p working copy of the source**.
   Only the final is rendered from full resolution. HyperFrames uses `render --quality draft` and is then scaled.
2. While building, Claude writes **`events.json`**: one record per thing it ADDED, `{id, type, t0, t1, text}`, covering captions,
   headlines, graphics, zooms, images, B-roll, SFX, music and **every cut**. Ids must stay the same across re-renders so notes
   stay attached.
3. `register_review.py --id <id> --title --preview p.mp4 --events events.json --words words.json [--original o_720.mp4] [--batch name]`
   prints `http://localhost:4190/v2/?r=<rev>#<id>`. `?r=` is a revision number that goes up on every register, so an open page
   reloads by itself.
4. Claude starts `review_wait.py` with `run_in_background: true`, opens the URL in the Claude desktop browser pane and **ends its
   turn**. It never polls in a loop.
5. On wake: `register_review.py --id X --status` prints compact JSON: approval status, `applyToBatch`, and the **open notes only**,
   each `{id,t,t1,tag,eventId,text,reply}`. Claude applies them, re-renders only what changed, registers again with the same id,
   then `--reply <note-id> "one line"` for each note (status set to done). Then back to step 4.
6. `approved`: render the full-quality final, then `--mark-final`. Saying "approved" in the chat counts too.
7. Rules: never skip review because an edit is "small". A creator's **first edit with any style is always reviewed**, even if
   their setup says "straight to final". Claude never writes `notes.json` by hand.

### 1.3 Data on disk (`~/edit-review/`, or `$REVIEW_HOME`)
```
projects/<id>/manifest.json   {id,title,duration,width,height,aspect,fps,batch,video:{edited,original},events[],transcript[],sections[],rev,registeredAt,finalPath?}
projects/<id>/notes.json      [ {id,t,t1,text,tag,eventId,status:"open"|"done",created,updatedAt,version?,reply?,repliedAt?} ]
projects/<id>/approval.json   {status:"preview"|"changes"|"approved"|"final", applyToBatch?, at}
handoff.jsonl                 one line per button press: {project,title,action,applyToBatch,openNotes,at}
listening.json                {pid, since, pids[]}  written by review_wait.py while it waits
.cursor / .cursor.last / .cursor.lock   delivery cursor for handoff.jsonl
```
- **Event normalisation** (register): a missing `t1` becomes `t0 + 0.3`. A missing id gets a stable one,
  `type-t0-sha1(text)[:6]`, with `-2`/`-3` added only for exact repeats. Pipelines that use `kind` bar/hf/insert/side/def are
  mapped to types, and coloured caption tokens `toks [[word, colour]]` become an `emphasis` list.
- **Transcript lines**: words are grouped into a line until the speaker changes, a gap is over 1.2 s, the line reaches 28 words,
  or a sentence ends after more than 6 words. Spans of `speaker_1` over 20 s (gaps under 60 s merged) become "Second speaker"
  sections.
- **Locking**: `notes.json.lock` is created exclusive and holds `"<pid> <unix s>"`. It is retried every 25 ms for up to 2 s, then
  the writer goes ahead anyway. A lock is stale after 5 s. A lock is only removed by checking its content still matches what this
  process wrote (inode checks fail on exFAT). Every write goes to a temp file and is renamed.
- **Merge rule** (server `mergeNotes`): notes are merged by id, and the newer `updatedAt` wins. The same `updatedAt` means a retry
  and changes nothing. `reply`/`repliedAt` always come from disk (Claude owns them). If Claude marked a note done *after* the
  creator's last edit, the done mark stays. A broken `notes.json` returns 503 if it changed in the last 5 s; otherwise it is moved
  aside as `.unreadable-<time>`.

### 1.4 The review page (v2)
- **Lanes** (the "timeline of every edit"): Text + captions, Cuts, Graphics, Images + B-roll, Inserts, Sound, Sections, My notes.
  There are 16 known types, each with a name, colour and lane (e.g. cut `#ec7063`, broll `#48c9b0`, sfx `#85c1e9`). An unknown type
  shows as a grey "Edit".
- **Tabs**: Notes (filter Open / Done / All), **What's in it** (the event list, filterable), Transcript.
- **Note composer**: N starts a note at the playhead and pauses the video. E ends the note's stretch (`t1`). There are 8 tag chips:
  `Wording, Timing, Colour, Remove, Add, Image, Design, Audio`. **Auto-link**: `pickEvent(t)` looks at the edits on screen at `t`.
  If there is exactly one, the note attaches to it and says "About the only edit on screen (Caption). Pick 'General note' if it's
  about something else". If there are several, it asks the creator to pick one. Drafts are kept in `localStorage`.
- **Edited / Original switch** (O key), speeds 0.5x to 2x, frame step `, .`, `[ ]` jumps to the previous/next edit, J/K/L.
- **Two buttons**: "Send notes to Claude" copies a plain-text brief to the clipboard and writes a handoff line. "Approve & render
  final" has a checkbox: *"Part of a batch: apply the style from my notes to the other videos and render them without separate
  reviews"* (`applyToBatch`).
- A 4-step status bar: Review, Changes, Approved, Final. The page polls notes every 4 s so Claude's replies show up live. It shows
  "Claude is listening" (from `listening.json` plus a live-pid check) and takes the creator's accent colour from the profile.
- Security: the server only answers on localhost (to block DNS rebinding), rejects cross-site `sec-fetch-site`, checks Origin
  on writes, caps request bodies at 8 MB, serves video with Range and `no-store` so a re-render over the same file isn't served
  from cache.

### 1.5 How Claude waits: not a long-poll
`review_wait.py` is a **background process that checks a file**. Every 1 s it looks at `handoff.jsonl`. When something new
arrives it waits 1.5 s so a burst of presses comes through together, then takes the cursor lock, prints every unread press with
that video's open notes, moves the cursor (only after printing, so a crash loses nothing), and exits 0. Claude Code's background
task finishing is what wakes Claude. It times out after 8 h (exit 3). The first run starts at the end of the queue. Several
listeners can run at once (two chats), and each press goes to only one of them. While waiting it costs **zero tokens**, and Claude
has ended its turn.
Benefic: `studio_wait` / `studio_wait_any` are MCP tool calls that *block inside* the turn. That also costs no tokens, but it holds
the turn open and has a timeout. The pack's approach lets the user type in the chat while a preview waits. Benefic could offer
`benefic wait <job>` as a background command that exits when there's news. That is optional; the MCP way works.

### 1.6 Batch flow
Build and review **video 1 only**, registered with `--batch`. On approval, read `approval.json`:
- `applyToBatch: true`: turn **every note on video 1 into a rule** ("captions one size smaller", "hook on screen 3 s", "no
  music"), apply those rules to the rest, render and register their previews with the same `--batch`, then render their finals
  **without waiting**. Always list the rules that were carried across. One render at a time.
- `applyToBatch: false`: review each one.
- The course (lesson 5) says the rest is built "in parallel with background agents", which contradicts the skill's "one render at a
  time". The likely reading: agents build in parallel and renders run one after another.
- "Approve + final notes in one message" (lesson 5): "approve and render... but increase the music by 4 dB and move the hook down...
  then batch the rest". The approval and the last fixes go together, and those fixes become batch rules too.

### 1.7 How it saves tokens
- 720p previews and partial re-renders ("re-render only what changed").
- `--status` prints only **open** notes, compact, sorted by time, with the edit each one is attached to. Claude never reads the
  manifest or the full notes file.
- Waiting costs nothing (background process, no polling by Claude).
- Batch: one reviewed video, the rest run on rules, so there is no review cycle per video.
- "Long batches: start a fresh Claude chat every few videos (or `/clear`)."
- `watch` frame budgets (section 4) and the "ask whether they want a section before burning tokens" rule.

---

## 2. Editing styles gallery (`skills\editing-styles\`)

`scripts\show_styles.py` (24 KB) prints a short list for the chat and writes `~/edit-studio/styles.html`. With `--web`, Edit Studio
serves it at `localhost:4191/styles`, linking media instead of embedding it.

### 2.1 Where the data comes from
- **Catalogue**: `skills\edit-studio\catalog\catalog.json`. It has `styles`, `carouselStyles`, `moreSkills`, `comingSoon`,
  `tagNames` and `layoutNames`, plus Studio-only keys (captionStyles, hookStyles, mixParts, mixConflicts, safeZones...). If Edit
  Studio isn't installed, it falls back to its own `studio-catalog\` copy.
  One style entry looks like: `{id, aliases[], name, kind: reel|long|clips|carousel|caption|tool, blurb, cues, layouts[full|split|anim], tags[], inputs, chatOnly, say, aspect, lends{graphics,layout,hook,sound}, settings[{id,label,type,default,hint,to}]}`.
  `settings[].to` says in plain words how a UI toggle maps to code (e.g. "K.agenda(...) in build.py: on = call it while...").
- **Samples**: the script looks in `~/edit-studio/style-samples/` first (the creator's own, never shipped), then
  `edit-studio\app\public\styles\`. Files are `<id>.mp4` (an **8 s muted loop cut from a real finished edit**, 404x720 or 720x404),
  `<id>.jpg` (440x782), `<id>-wide.jpg` (640x360), and `sketch\<id>.svg` (a drawn placeholder coloured with the accent via CSS
  classes). Each card falls back in that order: loop, picture, sketch, name placeholder.
- **Installed?** A style counts as installed if any of `[id, aliases, ~/edit-studio/aliases.json[id]]` has a `SKILL.md`.
  `extra` entries are hidden when they aren't installed. Other missing ones go in "Not installed".
- **Saved styles first**: any skill folder with a `studio-style.json` (`{name, base, baseName, description, savedFrom, layouts}`
  plus `thumb.jpg`) shows in "Your saved styles" with an accent border.
- **First-time badge**: shown when the skill has `setup/apply_profile.py` but no `.configured` file.
- Groups in this order: Your saved styles, Reels, YouTube, Caption templates, Clips from a long video, Carousels and stories, Vlogs /
  writing / B-roll, Edit these from the chat (anything with `inputs > 1` or `chatOnly`), Not installed, Coming soon.
- Each card shows: the loop, the name, the blurb, "Pick it for:" cues, tags (layouts, "2 recordings", "Chat only", "First time: a few
  questions"), the **line to say** with a Copy button (`Edit these in <name>`), and `Skill: <id>`. Loops only load and play while on
  screen (IntersectionObserver with 120 px margin, `preload="none"`, respects reduced motion). Card shapes are 9:16, 16:9 and 4:5.

### 2.2 How "Help me pick" decides (runs in the browser, no AI)
Inputs: one **"I'm making"** chip (reel / long / clips / carousel / other), any number of **"It has"** tag chips (26 tags in
`tagNames`, e.g. advice, steps, tools, numbers, list, rank, buckets, chain, story, images, broll, calm, explain, argument, teach,
document, call, two, trip, writing, quotes, launch, growth, captions), and a free-text box.
1. The text is matched against 27 keyword regexes (`KW`) that map words to tags. Examples: `rank` matches /rank|tier|best to worst/;
   `numbers` matches /$|revenue|price|views|%/; `call` matches /call|podcast|interview|zoom|webinar/.
2. If no chip is picked, "I'm making" is guessed from the text by 5 regexes (`MK`): reel matches /reels?|shorts?|tiktok|9:16/, and so on.
3. Styles are filtered to the chosen make. Each gets a score: `3 x (tags hit by chips or text) + min(word overlap with name+blurb+cues, 3)
   + 0.5 if installed + 0.1 if a make was chosen`. Words in the overlap must be longer than 3 letters and not in a stop list.
4. Styles scoring 0.6 or less are dropped. If the top style has a real tag hit, only tag-hit styles are kept ("a real match beats a word
   match"). The **top 2** are shown, each with "Good for: <tags>", the line to copy, and "See it" (scrolls to the card and flashes it).
The SKILL.md asks Claude to do the same in chat: recommend one or two styles and say why in one line. Lesson 7 bonus prompt: "Watch these
videos and recommend an editing style for each one. Give me a table."

---

## 3. Creator setup (`skills\creator-setup\`)

### 3.1 Profile: one file, many skills
`~/.claude/creator-profile/` contains:
```
profile.json         shared answers + "skills": {<skill>: {own answers}}
assets/fonts/  assets/avatar.jpg  assets/sfx_map.json  assets/music.json
brand-kits/<id>/kit.json (+ pictures, fonts)   brand-kit.html
notes/<skill>.md  notes/all-styles.md          (## Style overrides, ## References)
brand-voice.md  brand-voice-<client>.md         (bonus skills)
```
**Profile keys** (from SHARED-SETUP.md): `creator_name, brand_name, handle, platform, niche, accent, accent_name, bg (#050505), paper
(#F2F0EC), grey (#9A928A), font_main_name/_bold/_regular, font_accent_name/font_accent, font_caption_name/font_caption, transcriber
(elevenlabs|local), language (ISO 639-1 | auto), output_rule, media_drive, broll_dirs, broll_source, work_root, projects_root, sfx_dir,
music_dir, music_rule (ask|pick), proof_dir, website, tagline, voice_note, watermark_on, watermark_position, brand_kit_shown`.
Fonts are stored as `{"file": "X.ttf"}` or `{"local": ["Full Name", "PostScript-Name"]}` (for .ttc fonts or Adobe Fonts). Both can be
given: `local()` first, the file as fallback.

**Filling skills** (`setup\apply_profile.py`, 14 KB, the same copy in every skill): `@@UPPER_SNAKE@@` placeholders map to lower-case
keys. The first run snapshots every file that has a placeholder into `setup/.pristine/`, and every later run renders from that
snapshot, so changing an answer and running it again updates the skill. Accent tints come from `like()`: the reference tint's
lightness, in the new accent's hue, with saturation scaled. The default accent `#D9772B` gives back its tints exactly. Running it
writes `.configured`. `--set` saves shared answers; `--set-skill` saves answers for one skill. `--set language=` also syncs Edit
Studio's own `config.json` language, because the Studio setting wins.
`scripts\apply_all.py`: runs every skill that has `setup/apply_profile.py`. It reports READY, NEED THEIR OWN ANSWERS and **TO FIX**
(fonts not found, blanks left, crashed fills), each listed once across all skills.

### 3.2 The interview (rules worth copying)
One question per message. Use a picker for choices (2-4 options, recommendation first) and plain chat for free text. **Never guess
from memory or CLAUDE.md**, except to read back an answer already saved. Say why you ask. **Show, don't describe** (a colour swatch,
a line set in their font). Offer the default when they don't care. Save each answer straight away. Read the whole profile back at the
end. Sections: A1 who you are, A2 colours (taken from a brand guide, logo or **website**; three suggestions if they have no brand),
A3 fonts (3 roles; find the files on disk; Inter static TTFs from the rsms release; never download a commercial font from an
unofficial site), A4 avatar (square, 400 px or more), A5 transcription, language, A7 folders, A8 sound (`sfx_probe.py` lists each
file's length and peak dB, guesses roles from names: woosh, swish, swoosh, pop, shine, swirl, slide, accept, dtext, data, whip, each
with a max length, e.g. pop 0.4 s, swirl 2.0 s; only woosh and pop are required, the rest fall back to those), A9 real material
(`proof_dir`). Then **References**: 2-3 videos. Watch each, write down layout, cuts per 10 s, captions, the first 2 s, graphics,
colour and sound, compare with the style defaults, and **only the changes they pick become rules**.

### 3.3 Answering every style's first-time questions in one go
`apply_all.py --questions [--json]` returns `{skills: {skill: [ {key, ask, default, required, work_out} ]}, shared_missing, asked_by_several}`.
Claude asks the **shared ones once** (how they film, check before building or build first, how videos end) and saves the answer to
each style that needs it, then goes style by style with the default offered first. Questions that need a sample clip (crop windows)
ask for **one** short raw clip and use it for every style. After the pass, editing templates have defaults for everything, so none
of them asks anything before its first edit. Only the non-editing tools keep their own questions.

### 3.4 The notes/rules learning loop
Every style's SKILL.md says: if the style is configured, read `profile.json`, then `notes/<skill>.md`. **Rules under `## Style
overrides` win over the SKILL.md defaults.** A new rule ("never do X") is written to that file, dated, **the moment it is said**.
`notes/all-styles.md` holds rules that apply to every style, plus references from setup. Benefic already does better than this with
`benefic bake` (rewrite the rule rather than stacking another, plus a diff in NOTES_LOG.md). The one thing Benefic lacks is a
**global rules file that every preset reads**.

### 3.5 Brand kit (`scripts\brand_kit.py`, 54 KB, standard library only)
Kit = `brand-kits/<id>/kit.json`. The `default` kit **mirrors profile.json**: reading it reads the profile, and writing it writes
the profile. Fields: `brandName, creatorName, handle, platform, website, tagline, niche, voiceNote, accent, accentName, bg, paper,
grey, logo{light,dark}, avatar, fonts{main,accent,caption}, watermark{on, position: top-left|top-right|bottom-left|bottom-right},
sfxDir, musicDir`. Picture slots are `logo_light`, `logo_dark` and `avatar`. Commands: `new/set/asset/clear/delete/list/show`.
`brief <id>` gives the "BRAND KIT" lines for a job brief. `for-video <proj> --kit <id> --skill s` copies the style skill privately
into `<proj>/work/brand-kit/`, filled with a **client's** kit, without touching the installed skills (this is how a client kit
reaches one video). The page is one self-contained HTML file: the logo on light and on dark, swatches with hex codes, each font set in
real words, a sample hook, caption and lower third, and the avatar. It checks contrast (`readable(fg,bg,need=3.0)`) and flags fonts
that aren't on the computer. Setup ends by **showing** this page, and `brand_kit_shown` is set so the kit's questions are only asked
once.

### 3.6 Transcription (`scripts\stt.py`, 38.7 KB; the same file is copied into about 35 skills)
- One output shape whatever the engine: ElevenLabs Scribe `{words:[{text,start,end,type:"word"|"audio_event",speaker_id}], _engine}`.
- **ElevenLabs** (recommended): `scribe_v2`, falling back to `scribe_v1`. Keyterms only on v2. Diarize and tag_audio_events are
  options. A 401/403 isn't retried on the other model. **About $0.22 per hour of audio**, and the README notes a free plan with a few
  hours a month. Lesson 2: give the key **Speech-to-Text permission only**, because "giving it everything can charge you more".
- **Local**: `npx hyperframes@0.8.140 transcribe`, which uses **Parakeet if installed, else whisper.cpp**. The model is `small.en`
  (487,614,201 bytes) for English or `small` (multilingual) otherwise, about 500 MB, in `~/.cache/hyperframes/whisper/models`. The
  audio is **split at pauses of 0.5 s or more**, with parts over 25 s split again at their longest pause, and **3 parts run at once**.
  The reason given: given a whole recording, whisper drops a sentence after a long pause and folds a false start into the next take.
  Quiet speech more than 15 dB above the noise floor for 0.3 s or more gets parts of its own. Caveats stated plainly: word edges
  are looser, a repeat said with no pause can come back only once, **no speaker labels**, so cuts need a closer listen.
  `_made_up()` / `stretched()` look for hallucinated words.
- Language order: the Studio's config, then the profile, then `en`. `auto` means detect, with a warning that accented English or
  short clips can be misread as another language.
- Benefic comparison: WhisperX large-v3 on the GPU is far more accurate than whisper.cpp small, and Benefic already measured it
  against ElevenLabs (95.3% word agreement, median 12 ms). **Ideas worth taking from stt.py**: splitting at pauses to stop dropped
  sentences after long pauses (check whether WhisperX's VAD already covers this), giving quiet speech its own parts, and the
  hallucination check.

### 3.7 How keys are stored
- `add_elevenlabs_key.sh`: the creator runs it themselves in Terminal. `read -s` hides typing. It strips pasted `export`, `KEY=`
  and quotes, rejects anything with spaces, quotes, `$`, backticks or backslashes, sets `umask 077`, backs up `~/.zshrc` to
  `.zshrc.bak`, removes older key lines, adds `export ELEVENLABS_API_KEY="..."`, **never prints the key**, then checks it with
  `stt.py --key` run with `env -u ELEVENLABS_API_KEY`, so the check proves the file has the key.
- `stt.py key_source()`: the environment first, then the **last** key line in `.zshrc, .zprofile, .zshenv, .bash_profile,
  .bashrc, .profile`. It even runs `$(security find-generic-password ...)` command lines in a subshell. That is more reach than
  Benefic should have: Benefic should read **environment variables only**.
- The rule repeated everywhere: never ask for a key in chat, never type it for the user, never open the shell profile yourself
  (it holds the key).

### 3.8 Windows (`WINDOWS.md`)
Tools come from `winget`: Git, OpenJS.NodeJS.LTS, Gyan.FFmpeg, Python 3.12, Chrome, yt-dlp. Use `python`, not `python3` (the Store
stub). Run `.sh` files with `bash`. VideoToolbox becomes `libx264 -preset fast`. **Apple Vision becomes MediaPipe** (face detection,
face mesh, selfie segmentation) in a private venv, written to print exactly what the Swift helper printed. Face blur uses ffmpeg
`boxblur`/`pixelize` in each box. `sips` becomes ffmpeg/Pillow, `afconvert` becomes ffmpeg, `mdfind` becomes `find`/`ffprobe`, and
`pbcopy` becomes `clip.exe`. Edit Review: if `start_review.sh` fails (`lsof`), run `node server.js` directly. It is "not tested end
to end on Windows". Benefic is already Windows-native (NVENC, YuNet, BiRefNet), so there is nothing to take here.

---

## 4. Watch skill and the APIs the pack uses

### 4.1 `skills\watch\` (MIT, adapted from bradautomates/claude-video)
`watch.py <url|path> [--start --end --max-frames --resolution 512 --fps --transcriber --language --no-transcribe]`.
yt-dlp download, then **native captions first** (VTT, rolling YouTube duplicates removed, `transcribe.py`), then the creator's
transcriber as a fallback on mono 16 kHz FLAC (only the requested range when one is given).
**Frame budget** (frames.py, never more than 2 fps):
| Full video | Frames | Focused range | Frames |
|---|---|---|---|
| 30 s or less | about 1-2 fps, up to 30 | 5 s or less | 2 fps, up to 10 |
| 30 s-1 min | about 40 | 5-15 s | 2 fps, up to 30 |
| 1-3 min | about 60 | 15-30 s | up to 60 |
| 3-10 min | about 80 | 30-60 s | about 1.3 fps, up to 80 |
| over 10 min | 100, sparse, warns | 60-180 s | about 0.6 fps, 100 |
Frames are 512 px wide by default; use 1024 only for reading on-screen text. Claude reads every frame in one parallel message.
**Groq: the course and the code disagree.** Lesson 3 says watch "needs a free Groq key (gsk_...)", but the pack's CHANGELOG says the
Groq/OpenAI Whisper fallback (`whisper.py`, `~/.config/watch/.env`) **was removed**, and the README says "no Groq or OpenAI fallback
and no extra API key". The upstream original used Groq first, then OpenAI.
Benefic has `benefic fetch` + WhisperX + `benefic style --from <url>`, which covers this. The useful idea is the **frame budget table**
for the time Claude looks at a reference.

### 4.2 API table
| API / service | Used for | Free/local alternative in the pack | Cost (as stated in pack/course) |
|---|---|---|---|
| **ElevenLabs Scribe v2/v1** | Word-timed transcripts, speaker labels, audio events, keyterms | HyperFrames `transcribe` (whisper.cpp small / Parakeet), split at pauses | About $0.22/hour of audio; free plan with a few hours a month |
| **Groq Whisper** (course only) | Watch-skill transcript when a video has no captions | Native captions via yt-dlp, then the creator's transcriber | "Free key" (GroqCloud); removed from the code |
| OpenAI Whisper (upstream only) | Same, second fallback | Same | Paid per minute; removed |
| **Openverse API** | Image search for beats (`fetch_images.py` in about 4 reel skills) | It *is* the free option: no key, openly licensed, no stock watermarks | Free |
| **Wikimedia Commons API** | Fallback when Openverse is down or finds nothing; real covers and logos (`web_assets`) | Free | Free |
| Bing image scrape (`--source bing`) | Image search | Openverse | Free; pack says "often unrelated, don't rely on it" |
| **Pinterest via Claude in Chrome extension** | Better mood images, a few searches at a time in the creator's own logged-in Chrome | Openverse script, plus own folders first | Free (needs the extension). Pinterest blanks the built-in browser after a couple of searches, and Google Images shows a robot check: "never try to pass it" |
| Google Images (browser) | Real faces and logos of named people and products (glass-explainer) | Disk search first (`find_assets.py`), simple mock-up last | Free |
| Pexels / Pixabay (browser) | Moving stock clips, about 1 in 3 slots in natural-story-reel, 2-4 s, muted, no logos | Own B-roll library first; a still with zoom if nothing fits | Free |
| Epidemic / Artlist | **Not in the pack.** Music is "your own music folder" (`music_dir`, `music.json` favourites) | Own folder; reminder that commercial tracks can get a post muted | n/a |
| **vidIQ connector** (bonus) | YouTube outliers, title structures, transcripts | `content-research\scripts\outliers.py` (yt-dlp, views / channel median) | Free plan works; about 5 credits per call, a full run 35-55 calls |
| **Sandcastles connector** (bonus) | IG/TikTok/Shorts outliers, top hooks and formats | none (YouTube-only backup) | Paid plan; `analyze_video` costs 1 credit, search is free |
| HyperFrames cloud/lambda | Mentioned in the HyperFrames docs | Local render | Not used by the editing skills |
| Wispr Flow (course) | Dictating prompts and notes | Typing | Third-party app |
Optional HyperFrames extras that `doctor` flags (Docker, Kokoro TTS, MusicGen) are **ignored on purpose** by the pack.

---

## 5. Waitlist bonuses (`PACK\Waitlist-Bonuses\skills\`)

**content-research** (12.5 KB + `outliers.py`): idea research by **outlier score** (views compared with the channel's own normal; a
10x on a small channel is better evidence than a big channel's ordinary hit). Flow: channel, outliers, hooks/formats, patterns, why
they worked, what transfers, remix, A/B choices. It uses vidIQ/Sandcastles MCP connectors, checks credits first, and offers a "light
run" of about 10 calls. The free backup `outliers.py` uses yt-dlp: score = views / median of the channel's recent videos; `--min` is 3
for channels and 5 for searches; channels with fewer than 8 videos are skipped; a baseline under 0.1% of subscribers counts as broken;
Shorts are up to 180 s; `--phrase` searches a title *structure* with no topic. **Reusable for Benefic**: `outliers.py`'s scoring as a
pre-production tool next to `benefic style --from <url>`, so the reference videos picked for style sampling are proven outliers.

**viral-hooks** (5.6 KB + 58 outlier hook structures + a vault of about 1,000 templates in 7 plays: authority, comparison,
day-in-the-life, educational, myth-busting, random, storytelling): every hook must **cite a template**, use only real proof (numbers
missing from the brief become `[your number]`), pass the **3C check** (Clarity, Curiosity, Change), and the top 3 are given as
**spoken / on-screen text / visual** layers ("the on-screen text should add to the spoken hook, not repeat it"). There is a list of
banned AI words. **Reusable**: Benefic's hook block (M22) and clip hooks (M18/M26) could take the 3-layer rule and the "text adds,
doesn't repeat" check. The vault itself is the creator's content, so link to it rather than copying it.

**brand-voice-interview** (6.3 KB + template): it asks for samples **before** any questions (real speech beats self-description), then
asks 17 questions one at a time (audience, offer, beliefs, story, proof marked public/private and named/anonymous, how you sound), writes
`brand-voice.md` (120 lines or less), and **tests** it with 3 lines; each correction becomes a rule. **Reusable**: part of the M25
profile interview, for caption wording, hook text and the words used on screen.

**transcript-to-content-ideas** (8.2 KB): a call or transcript gives an analysis (claims, contradictions the transcript *really*
supports, emotional flashpoints, audience), the user confirms, then 15-25 ideas, each with a format, hooks, an angle and a **transcript
anchor**. Strict client privacy (no names, numbers or health; describe it as a pattern instead). **Reusable**: it fits Benefic's clip
mining (M18). The "transcript anchor" equals the clip's source span, and the privacy rule should become a clip gate for coaching calls.

**The 5 carousels** (big-type, proof-wall, seamless-panorama, this-vs-that, tier-list): they share `engine.py` (7.5 KB): **1080x1350
slides drawn in headless Chrome, exported at 2x, plus a contact sheet**, filled from the profile (`@@ACCENT@@`, fonts, theme,
counter). Each has a small `make.py` and a `slides.json` with `**bold**` marking the accent word. Data shapes: big-type `{slides:
[{image, text "A\nB\n**C**", sub, place}]}`; proof-wall `{title, hook, proofs:[{image, headline, note}], final_title, cta}`; panorama
`{title, hook, steps:[{title,text,image?}], cta}` (one long graphic cut into slides, with something always sitting across the join);
this-vs-that `{left, right, title, items:[{side,text,why}], verdict, cta}`; tier-list `{title, hook, items:[{name,tier S-F,why}], cta}`.
**Reusable for a video editor**: (a) a "carousel from this job" output in `benefic deliver`, made from the job's transcript and stills
(Benefic already renders graphics in headless Chrome); (b) the tier-list and this-vs-that data shapes match Benefic's versus and
ranking graphics, so one JSON could drive both the reel graphic and the carousel; (c) proof-wall's "real screenshots only, never draw
fake ones" belongs in M25's real-asset ladder.

---

## 6. Course workflows (`PACK\Download the AI Editor Package.txt`)

| Workflow | What the user does | Benefic today | Gap |
|---|---|---|---|
| **Batch: one first, then the rest in parallel** | "Do one first so I can preview it in Edit Review, then mass-produce the rest after I approve" | `benefic batch`, `studio_wait_any`, multi-job queue | No **"apply my notes to the rest"** switch that turns video 1's notes into rules for the other videos |
| **Approve + last notes in one message** | "Approve and render, but +4 dB music and move the hook down, then batch the rest" | Approve and notes are separate actions | Allow approve-with-notes: fix, then final, without another review round |
| **Blend two styles** | "explainer panel + business reel, mix them" | `benefic engines` (side-by-side versions); presets extend | Rule from SKILL.md: the first style is the **engine** (cut, layout, render), the others **lend parts**, warn on clashes (two caption styles, two hooks). Edit Studio's `mixParts`/`mixConflicts` hold this (study A's area) |
| **Trial reels by reordering** | A tier list becomes 4 versions with the ranked items in a different order, then 5 "less waffle" ones under 60 s: 10 in total, same caption | Clip mining + child jobs | Missing: **segment reorder variants** (find the item spans of a list/ranking, permute them, keep the intro and outro) and a "tighter cut" variant with a length cap; render all of them in the queue |
| **Remote control from the phone** | Claude app, Code, Add device; `claude rc` in a terminal that stays open; `claude auth login` if needed; pin a chat with a one-tap reconnect | Nothing needed in Benefic: this is Claude Code itself | Just document it in Tutorials. Deliveries already make phone copies; add "save to Google Drive / iCloud folder" as a deliver target |
| **"ETA"** | Type ETA any time to check render progress | Render queue with progress | Make sure `benefic status` / the Studio show **time left**, not just a percentage |
| **Only keep the music finals** | "delete every version without music, keep the phone copy, only render the one with music" | `benefic deliver` with and without music | A deliver option: `--only music` plus cleanup to the recycle bin |
| **Recommend a style per video** | "Watch these videos and recommend a style for each. Give me a table." | `benefic style`, presets | A styles gallery + Help-me-pick (section 2) plus a per-video recommendation table |
| **Save my look** | Save the edit as your own style for batches | Presets + style sampling | A "save this job's settings as a preset" button (`studio-style.json` equivalent with `savedFrom`) |

---

## Adopt into Benefic (ranked)

1. **"Apply my notes to the rest" on approval (batch carry-over)**: **S/M**. Add a checkbox on the Studio's approve dialog when the job
   belongs to a batch. On approval, Claude turns each of video 1's notes into a rule for that batch only (written to a batch rules file,
   e.g. `projects/_batches/<name>/RULES.md`, and listed in each sibling job's PLAN.md), then runs the siblings with no review gate and
   reports the rules it carried. *Why it beats Benefic*: `benefic batch` runs jobs at once, but every job is still reviewed. This makes
   a batch of 5 cost one review.
2. **"What's in it" lane + notes attached to an edit**: **M**. Benefic already knows every graphic, SFX cue, cut, B-roll and caption
   (gfx.json, cues.json, timeline.json). Show them as lanes in the review grid, and when the user adds a note, auto-attach it to the
   only edit on screen (`eventId` + stage), or ask which one when there are several. *Why*: Benefic notes record `source` and the
   words around them, but not *which graphic or cue*. Attaching it sends the fix straight to the right stage and file without Claude
   guessing, which saves tokens and wrong fixes. Add `[`/`]` to jump to the previous/next edit.
3. **Note tags**: **S**. Eight chips (Wording, Timing, Colour, Remove, Add, Image, Design, Audio) on the note composer, saved as
   `note.tag`. Tags can send a note to a stage before Claude reads it (Colour to grade, Audio to sound). This is cheap, and it helps the
   bake step group rules.
4. **Styles gallery with "Help me pick"**: **M**. A Studio page listing every preset (`presets/*`, the pack-* looks, motus styles,
   saved styles first) with an 8 s muted loop per style (cut from a real delivered job: `benefic deliver` can write
   `presets/<p>/sample.mp4`), the line to say, what it's best for, and the 26-tag scoring in the browser (section 2.2), which is easy to
   port as is. Add `tags`, `cues`, `blurb` and `say` to `preset.json`. *Why*: Benefic's Effects page shows effects, not whole styles,
   and picking a preset today means knowing its name.
5. **Brand-kit page + one profile that fills everything (part of M25)**: **M**. Build `profile.json` from the pack's key list (3.1).
   Add a brand-kit HTML page (logo on light and dark, swatches with a contrast check, fonts set in real words, sample hook, caption and
   lower third) shown at the end of the interview and on the Studio Settings page, plus **client kits applied to one job** (the
   for-video idea: the job's design tokens are overridden in the job, never in `presets/default`). *Why*: M25 is planned but not built.
   This is a tested design and it already matches Benefic's rule that "a style changes only what differs".
6. **Interview rules and the "answer everything in one go" pass**: **S**. Put them in the M25 interview skill: one question per message,
   pickers for choices, read back saved answers, show don't describe, colours read from the website, fonts found on disk
   (`{file}`/`{local}` spec), shared questions asked once, one sample clip for every crop question. Pair it with
   **brand-voice-interview** (samples first, proof marked public/private) as an optional second interview that feeds caption and hook
   wording.
7. **Trial-reel variants**: **M**. `benefic variants <job> --reorder N --tight 60`: find the list or ranking item spans from the
   beat map, permute them (the first variant leads with item 3, as in the course), keep the intro and CTA, plus a "less waffle" cut with
   a length cap, each as a child job using the approved look, queued for render. *Why*: Benefic has clip mining, but nothing that makes
   *versions of one edit* to get past duplicate detection.
8. **Global rules file read by every preset**: **S**. Add `presets/RULES.md` (the equivalent of `notes/all-styles.md`), read before any
   preset's STYLE.md, which bake can write to when a note applies everywhere. *Why*: Benefic's bake writes into one preset or skill
   only.
9. **Frame budget for looking at references**: **S**. Use watch's duration-to-frames table (max 2 fps, 100 frames, 512 px, a denser
   budget for a named range) in `benefic style` analysts and whenever Claude watches a fetched video. *Why*: it puts a fixed limit on
   tokens for reference viewing.
10. **Local STT lessons**: **S, check first**. Test whether splitting at pauses of 0.5 s or more (parts of 25 s or less, quiet speech
    as its own parts) improves WhisperX on long takes with long pauses. Port the "made-up word" check into the transcript QA. Keep
    WhisperX as the default; do not adopt whisper.cpp small.
11. **Approve with last notes**: **S**. One action that applies the given notes and goes straight to the final export, skipping
    another review round (the course's lesson-5 pattern). Notes still get baked.
12. **Carousel from a job**: **L, later**. A `deliver` target that makes 1080x1350 slides (tier-list, versus, big-type over the job's
    stills, proof wall) with the existing headless-Chrome graphics renderer and design tokens. It reuses the M24 versus/ranking data.

## Optional APIs: design note

**Principle**: local is the default and always works offline. Each paid or cloud service is an **opt-in toggle**, off until the user
switches it on, and only works when its key is in the environment. Nothing is ever paid for silently.

- **Where the toggle lives**: in `profile.json` under `"services"`, per service:
  `"services": {"elevenlabs": {"on": false, "use": ["transcribe"]}, "assemblyai": {"on": false}, "groq": {"on": false}, "openverse": {"on": true}, "pexels": {"on": false}}`.
  A job can override it in `project.json` `"services"`, and the command line can override that (`--engine elevenlabs`, already in
  `stt.mjs`). It shows in the Studio Settings page as a switch per service with a status chip: *off*, *on, key found*, *on, no key*.
  `benefic doctor` prints the same table.
- **Keys come from environment variables only**: `ELEVENLABS_API_KEY`, `ASSEMBLYAI_API_KEY`, `GROQ_API_KEY`, `PEXELS_API_KEY`, and so
  on, set as Windows user environment variables. Benefic **never** reads shell profiles, `.env` files or `env.local`. It never writes a
  key, never prints one (report only "found" / "not found" and the variable's name), and never asks for one in chat. Setup tells the
  user how to set it themselves (`setx NAME value` in their own terminal, or System Properties). After that, Claude Code needs a
  restart. The doctor check reads `process.env` only.
- **Spending guards**: keys with the narrowest permission (the course's tip: ElevenLabs "Speech to Text only"). The engine prints the
  estimated cost before a paid call over a threshold (e.g. ElevenLabs at about $0.22/h times the audio length) and keeps a per-job
  spend line in the report. No retries on 401/403 (the stt.py pattern).
- **Fallbacks** (always automatic, always said in the report):
  | Need | Default (local/free) | Optional paid/cloud | If the cloud call fails |
  |---|---|---|---|
  | Transcription | WhisperX large-v3 (GPU) | ElevenLabs Scribe v2 then v1 (speaker labels, keyterms); AssemblyAI | Fall back to WhisperX and say why (no key, bad key, no credit, network) |
  | Speaker labels on calls | WhisperX + pyannote (if added) | ElevenLabs diarize | Single speaker, flagged |
  | Reference video transcript | yt-dlp native captions, then WhisperX | Groq Whisper (fast, free tier) | WhisperX |
  | Images for beats | Own library (M25), then Openverse, then Wikimedia Commons (no key) | Pexels/Pixabay API (`PEXELS_API_KEY`) | Next rung on the ladder; a clearly generic stand-in is listed in the report |
  | Mood boards | Openverse | Pinterest via Claude in Chrome (user's logged-in browser, a few searches; never scrape, never solve robot checks) | Openverse |
  | Music | Own `music_dir` + favourites | (none: licensing stays the user's call) | n/a |
  | Idea research | `outliers.py`-style yt-dlp scoring | vidIQ / Sandcastles MCP connectors (credits checked first) | yt-dlp only, labelled "YouTube only" |
- **Privacy line in Settings**: "On: your audio is sent to <service>". Off means nothing leaves the PC.

## Skip (with reasons)

- **The Edit Review server itself (port 4190, v2 UI, register/wait scripts)**: Benefic's Studio already does more: notes with
  pictures, words and source, before/after for every fix, drawing tools, versions, compare, MCP replies, `studio_wait_any`. Copy only
  the ideas above, not a second app.
- **review_wait.py's background-file listener**: Benefic's MCP `studio_wait` covers it. Add a background `benefic wait` only if
  ending the turn while waiting becomes useful.
- **stt.py's local engine (whisper.cpp small / Parakeet via HyperFrames)**: it is less accurate than WhisperX large-v3, which is
  already measured against ElevenLabs.
- **Reading keys from shell profiles / running `$(security ...)`**: it reaches too far. Benefic uses environment variables only.
- **The `@@PLACEHOLDER@@` + `.pristine` skill-filling system and copying files into about 35 skills**: Benefic presets read
  `profile.json` when they run. Writing the brand into skill text and keeping 35 copies of stt.py are problems Benefic doesn't have.
- **WINDOWS.md alternatives**: Benefic is Windows-native already (NVENC, YuNet, BiRefNet, ffmpeg). MediaPipe as a stand-in for Apple
  Vision isn't needed.
- **The Groq key lesson**: the pack's own code removed Groq. Only add it as an optional reference-transcript engine if the user wants
  speed over WhisperX.
- **Desktop launcher, Homebrew/xcode steps, skills-backup cleanup, Mac-only `start_review.sh` port checks (`lsof`)**: Mac/pack
  install plumbing.
- **The hook vault / outlier-hook lists, copied in**: they are the creator's written content (paid material). Link to them or use the
  3C / 3-layer rules instead of copying them into Benefic.
- **Sandcastles/vidIQ as built-in dependencies**: research isn't editing. If wanted, keep them as opt-in connectors (see the APIs note).
- **Bing image scraping**: the pack itself says it returns unrelated results.
