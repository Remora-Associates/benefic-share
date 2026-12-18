# BLENDER: session log

## 2026-11-30: workspace created
- Built the workspace: CLAUDE.md, README, skills `blender-storyboard` + `book-render`, `scripts/blender.ps1`,
  `scripts/storyboard_stills.py`, storyboard template.
- **Book turntable v1** (`templates/book-turntable/`): the scene is built from code. The book is sized from the
  cover scan's aspect, and the spine and back fall back to the cover's edge colour plus an optional spine title.
  Motion: glide in from -75° to front-on (f45), slow drift, full turn showing spine (about f90) and back (about
  f110), then settle front-on (f165-180). EEVEE, motion blur, DOF f/4, Khronos PBR Neutral view.
- Lighting first pass was about 3× too bright (navy came out sky blue). Lowered to key 40 W / fill 14 / rim 70 / top 14, HDRI 0.25.
- Test render `books/_sample` (placeholder cover): both aspects, 180 f, 30 fps, ProRes 4444 with alpha
  (`yuva444p12le`), about 140 MB (16x9) and 167 MB (9x16). Frames checked: arrive, hero, spine, back, settle all correct.
- Official Blender Lab MCP: cloned to `vendor/blender_mcp` (commit dbbf836), server installed in
  `Z:\BLENDER\mcp-venv`, add-on built and installed and enabled (auto-start, localhost:9876), Online Access turned
  on, registered in `.mcp.json`. End-to-end probe: 26 tools, `execute_blender_code` returned 5.3.0.
- Added the user's `saas-animation` v2 skill (`.claude/skills/saas-animation`, package archived in `docs/skill-packages/`).
- Still to do: real cover scans from the user; review the beats in `storyboards/book-turntable/storyboard.md`.

## 2026-11-30: "Old books, new inbox" opener (arc throw)
- Storyboard v1 (8 real Blender stills plus the arc on `storyboards/old-books-new-inbox/storyboard.png`) approved by the user, with two notes:
  make the hero the longest beat, and add a glint plus stars when the cover faces camera. Both are done: hero 2.0 s, total 8.0 s / 240 f.
- New template `templates/arc-throw/`: reuses book_lib's model, materials and lights. Motion is baked per frame from Hermite
  curves (`template.json`): parabola arc, wheel-like tilt, about 25% closer at the apex, one-way turn from -60° to 430°.
  The glint is an emissive diagonal band on MAT_FRONT driven by a keyed Value node; the stars are 4-point emissive meshes (big plus small, 45° offset).
- Title layer: Pillow (`title.py`), word by word, blur to sharp with a rise, 0.08 s stagger, out upwards. First and last frames are empty, so it loops.
- Defaults (the user didn't pick): transparent background, Georgia Bold placeholder font, loop.
- Render (sample cover): 3.3 min. `_sample_arc_9x16.mov` (ProRes 4444 alpha, 240 f, 187 MB) and `_preview.mp4` (1.1 MB). Checked a frame strip and the loop frames.
- Command: `scripts/blender.ps1 render-arc <slug> [-Preview]`.
- User asked for 4 s: new default `template.json` is 120 f (hero 1.5-2.6 s, glint 1.65-2.1, stars 1.72-2.57, title out 3.35). The 8 s settings are kept as `template.8s.json` and the old renders renamed `*_8s*`. 4 s render: 120 f with alpha, checked.
- Library batch: 21 covers from Z:\COPYWRITING\BOOKS\REMORA KNOWLEDGE (`scripts/extract_covers.py`, Influence = page 2, 4 margin-trimmed). The user's deliverable is now a transparent PNG sequence with no title (they add the text in their editor). All 21 rendered in 35 min, 120 frames each (about 100 MB), hero frames checked. Robert Collier (.azw3) is skipped until there's a cover image.

## 2026-11-30: flap-reveal storyboard v1
- New variant of the "Old books, new inbox" opener: the book flaps in like a bird (covers as wings, spine as body), claps shut and turns to reveal the
  front cover (hero 1.2 s, glint + stars), then tips back, falls flat and drops out of the bottom. 4 s, 9:16, transparent PNG, no title.
- `storyboards/flap-reveal/`: stills.py (8 Blender poses; page block split into two hinged halves), storyboard.html/.png, storyboard.md.
- Waiting for the user's approval before building `templates/flap-reveal/`.
- v2 (same day): user liked v1 but wanted a natural fall via the spine instead of the face-up flat fall. Beats 7-9 now: last clap (covers puff open and shut),
  roll over left, spine-first fall with covers drifting open. Hero 1.8-2.9 s. Waiting for approval.
- Approved; built `templates/flap-reveal/` (flap_lib.py, template.json, render_flap.py) and `blender.ps1 render-flap`. Page block split into two halves
  hinged at the spine; inner page faces use a dimmer flat material (pages_inner_dim 0.6) so the upstroke doesn't blow out. Stars are hidden from the
  render outside their twinkle (they left ~27 faint pixels on the empty end frames). Sample verified: 120 frames, frames 1 and 118-120 fully empty.
  Batch of all 21 books started (about 1.5 min each).
- User watched the v1 sample: "really not smooth at all... completely unnatural". Batch stopped (only the partial work folder was written, then deleted).
  Diagnosis by per-frame probe: wings stopped dead at each stroke end at 2.7 Hz (~35 deg/frame), body didn't react to the beats, the reveal was a slerp tumble
  (10 deg/frame), the hero froze for 20 frames, and the clap popped out of a dead stop. v1 is kept as template.v1.json / flap_lib.v1.py.
- v2 motion (procedural, template.json `flap/body/clap/fall`): continuous warped wing cycle at 1.6 Hz, bob + pitch wobble tied to the beat, pull-up stall
  + quarter turn reveal (one Euler chain, no slerp), hero creep, cosine-bump clap, gravity roll + drop. New storyboard format: animatic (every frame at 40%,
  ~75 s) + half-speed copy + filmstrip of every 3rd frame (`scripts/filmstrip.py`, `render_flap.py --animatic`). Board v3 waiting for approval.
- v4 (user note on v3: liked it up to f33; wanted the book closed + turning by f42 and front-on by f47): fold_s f33-42, stall 1.0-1.5 s, turn f35-47,
  hero drift now eases straight out of the turn (ease_out, no dead stop). Hero ~1.5 s; glint/stars moved to 1.75-2.8 s. Board shows every frame f30-50.
- v5 (user note on v4: rotation must happen at the same time as the close, starting f36, front by f47): fold f34-45, stall 1.03-1.5 s, turn f36-47 with a cubic
  smoothstep (starts visibly sooner than smootherstep). Peak 12.8 deg/frame around f42.
- v6 (user on v5: "all it seemed like happened was things got sped up"; wants a crisp clap, rotation from f36 on x+y to a pose like f43, f39-47 felt like fluff,
  redo don't speed up): clap is now an ease-in slap (close_s f32-40, power 2.2, peak 38 deg/frame at contact) + 5 deg rebound; the turn is one slerp from the
  flying pose to the hero pose (single tilted axis) over f35-46 with a cubic ease, peaking 12.8 deg/frame at the clap and settling by f47. The stacked pitch+yaw is gone.
- v7 (user on v6: it loses momentum after the rise and "falls into place"; wants it to keep rising past f36, snap shut high at ~f41, fall f41-45 with a slight tilt):
  height is now one Hermite curve (`path.sz`): steady climb to f35, brake into the peak at f41 (+0.15 screen m), gravity fall f42-46, soft settle by f50;
  clap slaps shut at f41; `drop_tilt` 7 deg sway during the fall. Arc formula no longer used for height.
- v8 (user on v7: highest point at f42 with a split-second pause, then the descent; glint on the close): sz peaks at f42 (+0.15), hang f42-45 (<3 mm/frame),
  fall f46-51, settle by f56; slap at f42 (close_s 1.1-1.367); glint 1.22-1.62 s (visible f42-46); stars 1.85-2.8 s.
- v9 (user on v8: glint/"glitter" to start at f45 while the descent is slowed; the pause at f50 not needed): sz now peak f42 -> short hang -> one slow
  ease into the hero spot by f61 (max 13 mm/frame, no undershoot); glint 1.33-1.78 s (visible f45-50); drop tilt over the whole descent.
- PAUSED by the user after v9 (2026-11-30). State: template.json + flap_lib.py = v9 motion; v1 backups template.v1.json / flap_lib.v1.py.
  No book batch has been rendered for flap-reveal (renders/_sample/_sample_flap_* are from the rejected v1). To resume: open the v9 animatic, get notes or a yes,
  then render the sample at full quality, check it, and run `blender.ps1 render-flap -All` (~1.5 min per book).

## 2026-12-02: Hot Take + Guess Less opener storyboards (preview stills v1)
- Source scripts: RUBRIC Scripts app (`ROBONUGGET/robonuggets-rubric-scripts/rubric-scripts/app/data/scripts.json`, 63 scripts). Read 3 Hot Takes
  (open rate, A/B tests, cruise discount) and 4 Guess Less (welcome reply, Xmas gifting, product spotlight, refer a friend). Guess Less catalogue =
  `ROBONUGGET/knowledge-base/campaign-types/campaign-master.csv` (157 campaigns, 7 categories).
- `storyboards/hot-take/`: HOT/TAKE rise in, heat, ignite, burn away bottom-up, smoke. stills.py = Mantaflow gas sim (replay cache, res 110,
  cache in `cache/hot-take-stills`) + Cycles OptiX. Learned: volume emission is per metre, so strength 2.5 shows nothing and 90 blows out to white
  under AgX; 70 on the `flame` attribute reads as orange. Open: the smoke clears by ~3.2 s (wanted ~3.7), beat-2 pre-glow too weak, no embers yet.
- `storyboards/guess-less/`: rotary card file, '?' cards flip, stops, campaign card pulled out to camera. stills.py (EEVEE). Camera at 38 deg
  azimuth so the wheel reads as a rolodex (front-on it looked like a stack).
- New `scripts/make_board.py` (board.json -> board.html/png over a checkerboard via headless Edge).
- Beats were not explicitly approved; the user asked for stills, defaults used (realistic 3D, card exits). Waiting for notes on both boards.
- Hot Take v2 (same day): user gave an AE paper-burn tutorial as reference. Rebuilt stills.py: cream paper, burn-in from 4 seeds,
  burn-out from 4 seeds via one shared distance+noise field (shader + GN band emitter), ember line + scorch halo, GN simulation-zone
  sparks, Mantaflow fire from the band only (now faint, like the ref). Burn radius keyed slow-then-fast (mid key at 60% time, 30% radius).
  Ember emission must stay low (~14) or AgX turns it white. v1 kept (stills.v1.py, frames_v1/, board.v1.json). Stills ~1.5 min (res 150, 50%).
  Both boards are in RUBRIC Storyboards (`ROBONUGGET/rubric-storyboards-beta-v0.1/rubric-storyboards`, ids hot-take-opener, guess-less-opener)
  via `scripts/pitch_from_board.py` + `node make-pitch.mjs`.

## 2026-12-03 - Hot Take + Guess Less: animatics and first full renders
- User asked to render both storyboards. Animatics first (storyboards/<name>/animatic/: animatic.mp4, half speed, filmstrip.png), motion checked, then full renders.
- Hot Take: stills.py got `--all --out` (same scene as the v2 stills, fluid res 150). Cycles OptiX, 100%, 32 samples, ~13 s/frame (~27 min).
- Guess Less: stills.py got `--anim --out`: real keyed motion (arrive f1-18, cubic ease-out spin to a stop at f52, card K swaps for the hero,
  lift and turn f55-72, '?' cuts to the title at f62, file sinks f62-92, hero + file drop out f100-118, focus distance keyed). EEVEE, ~5 min.
  Pose-only version kept as stills.poses-only.py.
- New scripts: scripts/make_animatic.py, scripts/encode_overlay.py (PNG seq -> ProRes 4444 + dark preview mp4).
- Outputs: renders/hot-take/hot-take_9x16.mov, renders/guess-less/guess-less_9x16.mov (+ _preview.mp4). ffprobe: prores 4444, yuva444p12le,
  1080x1920, 30 fps, 120 frames, 4.0 s. Checked over solid colour: clean alpha, last frame empty.
- Still open: placeholder fonts, Guess Less '?' -> title is a cut not a wipe (no glint), Hot Take flames kept faint (user's call pending).
  Not yet split into templates/<name>/ (lib + template.json) for swappable exports.

## 2026-12-04: Tristan Jones line-art spec
- New style spec `storyboards/tristanjones-lineart/style.md` (from Benefic's `tristanjones` preset study: 5 line-art reels
  frame by frame). Flat 3.5 px white line art, green #00B951 states, red X, sequential ease-out draw-on at 25 fps, no boil.
  Differences from doodle-style tabled. Nothing built or rendered yet: rig + pictogram library + one storyboarded test
  scene wait for the user's go.

## 2026-12-11: Hot Take + Guess Less split into templates (task C10, approved by Matthew, wave 2)
- New `templates/hot-take/` (hottake_lib.py + template.json + render_hottake.py + README) and `templates/guess-less/`
  (guessless_lib.py + template.json + render_guessless.py + README). Scene code ported 1:1 from the storyboard stills.py
  files (2026-12-03 renders); storyboards and old renders untouched.
- Parameters: text/card inputs, fonts, colours, frames (every beat is on a 120-frame base timeline and rescales), beat
  timings, burn seeds / fire sim (hot-take), wheel + camera (guess-less), render settings. Override with `--params file.json`
  or `--set a.b=value`. Wrapper: `blender.ps1 render-hottake "WORD/WORD"` and `render-guessless "<title>" -Category -Num`.
- Hot Take: seeds stretch to the new text's box; text wider than 1.45 m is scaled down to fit.
- TODO params (open creative decisions, unchanged): `fire.flame_emission` (flames faint), `face_to_title.mode` (only
  `cut`; wipe + glint not built), placeholder fonts in `text.font` / `fonts.*`. No campaign-master.csv batch yet.
- Test renders (low res): `renders/hot-take/_test-open-rates-lie/` ("OPEN RATES/LIE", 25%, fluid res 64, 12 samples,
  120 frames ~1.5 min + 7 check frames), `renders/guess-less/_test-xmas-gifting/` ("The Xmas Gifting Email", Seasonal &
  Calendar, No. 35, 25%, ~1.3 min + a 50% hero check frame), `renders/guess-less/_test-150f/` (frames=150 + Impact title
  font), `renders/guess-less/_test-wrapper/` (wrapper smoke test). All looked right on the contact sheets.
- Not done: no full-quality render of either template (not needed for the swap; storyboard rule unchanged).

## 2026-12-12: B12, the Short Form Academy brain in the storyboard skill (approved by Matthew, "run everything now")
- `blender-storyboard` skill: reads the brain's `brain/` only (editing §5, §6, §9, §11; hooks §2, §6). New required **Beat role**
  section in briefs (new `storyboards/_TEMPLATE/brief.md`) and a beat-role checklist at step 3: motion every 2-3 s, hook image
  inside 10 s, 1-2 s switches in the hook, 9:16 safe box x 60-930 / y 220-1440 (Benefic M42 SAFE_ZONES union, read from
  `Benefic/engine/lib/gfx.mjs`, not edited).
- `docs/VISUAL-HOOK-MAP.md`: 6 built templates + 1 spec + saas-animation mapped to the 46 visual hooks: built 5, partial 5,
  Blender-buildable gaps 14 (ranked; #1 A vs B Comparison, #2 Text/Arrow Pointer, #3 Screen Recording w/ Motion), not a
  Blender job 22. Pattern Interrupt has no template. Finding: the Tristan Jones field (y 940-1650) runs under the app's bottom zone.
- Example brief + beats (no stills, no build): `storyboards/ab-compare-example/`, marked example, not approved.
- No renders.

## 2026-12-13: B12 decisions applied (Matthew: "all recommended")
- **Queue: NEXT template = A vs B Comparison** (gap rank 1), at the **storyboard stage only**. Start from
  `storyboards/ab-compare-example/` (brief + beats, now marked "next template, beats not approved"). Next step: Matthew
  approves the beats, then preview stills, then build. Nothing built or rendered.
- **Comparison hooks hide the winner by default**, winner = separate payoff export: written into
  `docs/VISUAL-HOOK-MAP.md` §4 and the A vs B brief + storyboard.
- **Image from frame 1** is now a rule: blender-storyboard skill checklist + `storyboards/_TEMPLATE/brief.md` ("Frame 1
  shows"); the A vs B beats now open with both cards part-way in. Audit (alpha of existing renders' first frames, no new
  renders), table in VISUAL-HOOK-MAP §4: book-turntable, guess-less, doodle already fine; arc-throw blank f1-5,
  flap-reveal blank f1-6, hot-take blank f1-3.
  - Parameter edit made: arc-throw `title.in_start_s` 0.05 → -0.15 (`template.json`) and 0.10 → -0.2 (`template.8s.json`),
    with an `in_start_comment`; checked by running `title.py --frames 1` into the scratchpad (Pillow title layer only,
    2 % opaque on f1). The book itself still enters from off-screen.
  - Later builds (each a motion or code change, so storyboard gate): arc-throw book start inside frame; flap-reveal path
    start keys inside frame; hot-take reveal radius > 0 on f1 (`hottake_lib.py` `key_radius`).
- **Tristan Jones field:** spec fixed (`storyboards/tristanjones-lineart/style.md`): content at rest inside field px
  x 60-930, y 0-500 (= frame x 60-930, y 940-1440), `safe_rect_px`, preview draws the safe box; render size and Benefic's
  design.json unchanged. A first test render must confirm: nothing at rest below y 1440 / right of x 930, labels readable
  above the caption band, left 60 px clear, and the layout doesn't look top-heavy (fallback: move the field up in
  Benefic, needs Matthew's yes).
- No renders, no .blend changes.
