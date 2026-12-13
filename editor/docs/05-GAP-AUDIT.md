# Gap audit (2026-11-29): what Benefic missed from the sources

The user asked, after M20, to "go through all the source materials and pick up what you missed". Four read-only sweeps (subagents, each verifying absence by grepping Benefic's code, not only the docs), motus excluded (M20 ports it whole). Findings are leads checked against the code by the sweeps; each is re-checked before it is built. Ranked within each source group; **cross-source themes first**.

## A. Themes several sources agree on (highest value)
| # | Missing | Sources | Benefic today | Value / effort |
|---|---|---|---|---|
| A1 | **B-roll actually rendered** (cutaways over / split with the speaker, conformed: retime, grade toward the speaker's plate, 9:16 focus crop; ≤3 inserts/min; QA: speaker ≥65 % on screen, B-roll 20–35 %) | ghost-editor `insert_prep.py`, `broll_qa.py`, `references/broll.md`; SnippStudio `subtitles/broll.ts`, `fit-voice.ts`; rubric V2 lane; pack broll-stacked-text | beat map has a `broll` treatment + candidates + Studio lane, but `gfx.mjs:176` filters broll beats out; nothing renders them (roadmap M7 line "skipped for now") | high / M-L |
| A2 | **B-roll finding** (search by query: yt-dlp `ytsearchN:` with licence filter, Wikimedia/stock stills; index the user's own footage with face-ID so only the user appears) | ghost `broll_fetch.py`, `wikimedia_fetch.py`, `own_footage.py` (YuNet+SFace ≥0.40); yt-dlp | `fetch` takes a URL only; `broll.query` validated but unused | high / M (after A1) |
| A3 | **Punch-ins / push-ins** on the speaker (snap 1.0→1.1–1.35 on emphasis words or at jump cuts, slow push, optional zoom blur/shake; ≤3 comic punch-ins a reel) | Video-FX `DigitalZoom.tsx` + `ZoomBlur.tsx`; MGAE `camera.tsx` (living camera, `frameRect`); ghost `zoom.snaps/pushes`; SnippStudio keyframes/`cinematic.ts`; HyperFrames `push-in`, `camera-shake` | only advice text ("cover with a punch-in"); the only animated crop is the M18 reframe; style skill lists punch-ins as not reproduced | high / S-M (a scale key on the reframe sendcmd crop) |
| A4 | **Chart templates** (line/area that draws itself, bars, count-race, liquid-glass graph) | Video-FX `ChartGrow`, `LiquidGlassGraph`; MGAE `Metrics.tsx`; SnippStudio templates bars/pie/line; HyperFrames `data-chart`, `mk-line-graph`, `bar-chart-race` | `stat`, `3d-stat`, `3d-bars`, `hf-mk-progress-stat` only | high / S-M (import-hf for some) |
| A5 | **Finishing looks** (grain, halation, bloom, chromatic aberration, scan lines, lens, light leak, film-stock LUTs) | tutorial; SnippStudio `fxgl.ts`, `film-burn.ts`; ghost `film_look.py`; HyperFrames grain/light-leak blocks | `grade.mjs`: LUT + vignette; grain only as a CSS token for graphics; roadmap lists it "Later" | med / S-M (ffmpeg filters in the grade pass = preview = render) |
| A6 | **Caption/graphic legibility on the real picture** (contrast sampled behind the text, auto scrim/blend, phone-width sheet) | HyperFrames `check` contrast audit + captions.md blend rule; ghost `broll_qa.py` (≥48 px, ≥3:1) | check-page tests tokens and size, not contrast on the frame | high / S-M |
| A7 | **Hook overlay rendered** (2-line hook first ~3 s) + QA of the first 1.5 s | claude-shorts `HookOverlay.tsx`; ghost hook beat, `render_report.py` | `clips` writes `hooks` into clip.json; nothing reads them | high / S |
| A8 | **Motion-blur / scatter entrances** for graphics (blur words, rise smear, type-on hot tail, shimmer) | MGAE `kit/core.tsx`, `STYLE_BIBLE.md` §5 | runtime/templates use opacity/translate/scale/clip only | med-high / S-M |

## B. Studio / workflow (rubric, Videohub, SnippStudio) — overlaps M21 (Studio rebuild)
- **Edit by deleting words** in the Script tab (picture, sound, captions together) + transcript search. high / M.
- **Removed-parts lane with reasons, restore, raw-footage toggle (R), hide cuts (H)** (rubric). high / S-M.
- **Compare**: side-by-side / wipe / difference vs the previous version; loop range from I/O; timecode box (`1:23.45`, `+10f`); preview zoom; "watch only the changes" (Videohub). med / S each.
- **Export button** in the Studio (preset, range) (rubric, SnippStudio). med / S.
- **Command box**: exact phrases run engine steps locally, the rest goes to Claude with the selection (SnippStudio). med / S-M.
- **Batch session → N reels by script section** (rubric /cut). med-high / M.
- **Cleanup**: list intermediates with sizes, recycle not delete (Videohub janitor). med / S-M.
- **Render protection**: one render at a time, low priority, RAM watchdog (Videohub guard/jobs) — also needed for several videos at once (M21). low-med / S.
- **Agent drafts** (accept/reject per change, back to before Claude) (SnippStudio). med / L.
- Smaller: interactive silence cutter; scopes; watch-and-note mode; word-timing editor; emoji in captions; GIF/audio-only export; YouTube chapters + description; thumbnail templates; `frames` grid + "changes since" MCP tools.

## C. Graphics and effects (Video-FX, MGAE, HyperFrames, ghost)
- Clean plate + Vertigo dolly zoom (`plate.py`: average where the person is absent, TELEA inpaint). med / M.
- Cut-out effects: selective colour, spotlight, sticker-freeze, neon outline, word through the speaker (ghost `cutout_fx.py`). med / M.
- Frame Break (footage in a phone feed window, head/hands break out). med / M.
- Walls behind the speaker (headline/tweet wall, thumbnail masonry); end-card clip wall. med / M.
- Checklist (typed steps, tick burst, 0 of N, progress bar). med / S.
- UI-demo kit (cursor click-to-fill, prompt bar, status list, code card), phone mockup. med / M-L.
- Animated emoji pops (Fluent emoji, MIT). med / S-M.
- Zoom-through / whip transitions with radial blur + spin. med / M.
- More caption looks (two-tier, editorial emphasis, gradient, glitch, explosive, line-focus, bounce). low-med / S each.
- Hand-drawn arrows/boxes/pointers; telestrator freeze-and-draw; more lower thirds/social/CTA blocks; shader backgrounds; cover story / glass type; shutter strike; paper cut / doodle boil. low-med.

## D. Sound and footage
- Synthesised music bed + SFX, "manufactured drop" (low-pass intro before the drop bar) (MGAE `audio.mjs`, `music.mjs --filter-intro`). med-high / M (filter-intro alone S).
- Voice carve: dip the music in the voice's bands (HyperFrames `carve.mjs`). low-med / S-M.
- ffmpeg clean-up filters not used: vidstab, deflicker, lensfun, nlmeans/hqdn3d. med / S-M.
- Face-scored take choice (eyes on lens, no blink in the words) (ghost `takes.py`). med / S-M.
- Cover / thumbnail generator (cut-out on gradient + headline, 9:16 + 16:9) (ghost). med / S-M.
- Caption fix map applied after transcription (`{"cloud code": "Claude Code"}`) (Video-FX `fixes`) — check: unsure whether the cut plan already covers it. med / S.
- Speed ramps; take run-on so an SFX lands in air; variety ledger; measured taste ledger; RVM CPU matte fallback; caption translation. low-med.

## E. Club, Creator Skill Pack, SFX pack, tutorial (sweep 3)
Confirms A1 (B-roll; also unlocks pack-personal / broll-stacked / split-document looks), A3 (punch-in 112 % ≤1.5/min + 100→103-106 % drift over ≤45 s, from the pack's educational decision engine), A5 (finishing look: the tutorial's grain / scan lines / glow / CA / lens, promised in M8, never built), A7 (hook block: 2 lines, 84/80 px, white block from frame 1). New:
- **Personal B-roll library**: index once (SQLite FTS5 BM25 + Claude rerank, `--fresh`, usable segments, avoid_for, never-use, hash-tracked moves), search by meaning, plan-check, xmeml export (pack `personal-broll-library/scripts/broll.py`). high / M.
- **Real-asset retrieval with a tier ladder + ledger + image checks** (exact real example > screenshot > photo > illustration > custom > stock; reject watermarks, cookie walls, < 800 px; face-safe crops) (pack `educational-youtube-editor` `find_assets.py`, `get_asset.py`; `cutout-backdrop-reel` `fetch_images.py`, `check_images.py`). high / M.
- **Editorial decision engine + audit** (per-moment why vocabulary + 1-5 score, `left_alone`, intro rules: change within 3 s, something new every 2-5 s for 30 s; variety: same component within 150 s, 3 same states in a row, > 40 % text-led, speaker visible ≥ ~70 %) (pack `decision-engine.md`, `plan_check.py`). high for 16:9 / S-M.
- **Cut-hiding**: snap mode switches / graphic in-outs onto real cuts and check it (switch = frame/fps − 0.002; jump < 7.5 small) (pack `cut_times.py`, `check_cuts.py`). high / S-M.
- **Stacked captions** (small line + big line ~2.7× revealed 0.5 s later, key word in the emphasis font; fitted into letter gaps optional) (pack `broll-stacked-text-edit`, `fitted-stacked-captions`). med-high / S-M.
- **Creator profile interview** (brand colours, 3 font roles, logo, profile picture, handle, never-show list; derived ACCENT_LIGHT / ON_ACCENT / ACCENT_DARK / ACCENT_TINT) — Benefic reads `profile.json` but nothing creates it; the pack presets say "creator profile not set up" (pack `creator-setup`). med-high / S-M.
- **Real-interface kits** (Instagram notification stack, Google Doc scroll-and-highlight, Notion, phone Reel save tap) (pack `kit.py`). med-high / M.
- **Cut-out layouts**: backdrop (speaker small, jumps corners per image), 2×2 grid, depth-UI (pack `cutout-backdrop-reel`, `cutout-grid-reel`, `depth-ui-reel`; no presets for these). med / M.
- **SFX auto-pick by meaning**: 16 indexed roles never auto-assigned (notify, question, tick/clock for deadlines, glass, heartbeat, page, paper, zap, funny, bell…) — extend `presets/default/sound.json` keyword/kind rules. med / S.
- **Deliverables**: with- and without-music masters, phone copy < 30 MB, copy to Downloads (pack style-spec §12-13, tutorial). low-med / S.
- **Clip-mining extras**: hard gates (standalone clarity, sensitive content), "needs a yes first" + "left out" lists, auto hook-to-front, diarization, chapters (pack `coaching-call-clips`, `youtube-clips`). low-med / S.
- **Render lock** for parallel builders (`.render.lock`; the PDF saw 9 renders choke the machine) — also M21 multi-video. low / S.
- Lower: script writing + fact audit + outlier-opening library (PDF job 1, skill only); music favourites / generation prompt; pack look residue (rounded presenter panel, glass backdrop blur, tier table, Caveat notes, reel carousel); video-to-written-content and watch skills; gaze-driven document split; live NLE bridge; frame patch window (unneeded).
- **Coverage confirmed**: Digital Empire roles complete (234 files, 33 roles); Club beat-map ceilings, check-page, gates, notes→rules, measured lip sync, pickup swap all present.

## F. Proposed order (for the user to approve)
1. **M22 Footage moves + B-roll**: punch-ins / drift (A3), B-roll rendering + insert prep + QA (A1), cut-hiding snap (E), hook block (A7).
2. **M23 Finishing + legibility**: finishing looks (A5), contrast check + auto scrim (A6), stacked captions, SFX auto-pick by meaning.
3. **M24 Graphics library**: charts (A4), checklist, before/after, versus, funnel, real-interface kits, import the best HyperFrames blocks, blur/scatter entrances (A8), emoji pops.
4. **M25 Assets + profile**: personal B-roll library, real-asset retrieval with tiers, B-roll search (A2), creator profile interview.
5. **M26 Editorial engine**: decision-engine checks + audit, face-scored takes, clip-mining extras, deliverables.
M21 (Studio rebuild in the tensaikunai style + several videos at once) absorbs section B.
