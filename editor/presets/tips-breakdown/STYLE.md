# Tips breakdown

**Built** (M31). A 16:9 list video (tips, mistakes, steps, examples: 2-10 points) built like a top educational channel: a trailer-dense intro, a **chapter marker on each point**, side text beside the speaker, impact words, and two "angles" from one camera (hard cuts alternate wide and an 8-12 % punch-in on sentence starts). No burned captions. Each video draws **its own look** that never repeats the last two videos.

## In words
A 16:9 list video: a trailer-dense intro, a chapter marker on each point, side text and impact words beside you, punch-ins alternating wide / tight; each video draws its own look, never the same as the last two.

## The look (once per video, before the graphics)
`benefic look <job>` (the graphics build and `benefic moves --suggest` draw it on their own if you don't): seeded by the job name, saved in `plan/look.json` (preview = final), logged in `presets/tips-breakdown/look-history.json`.
- `chapter` rail · deck · pill · drum · grid (the chapter marker) · `card` glass · post · notes · bubble (the side text) · `impact` stack · outline · box · `punch` 1.08 · 1.10 · 1.12.
- Chapter and card avoid the last two videos' picks, the rest the last one. `--lock-last` = a series that keeps one look; `--repick` = draw again; `--look chapter=deck,card=notes` = force keys.
- **Never set `variant` in gfx.json for chapmark / sidetext / impact**: the look sets it.

## The grammar (beat-map step)
- **Intro (first 30-45 s): a graphic every 4-6 s, ~75 % of it on screen**, clean face between them ≥ 1.2 s. Use side text for the show and its promise, an impact word for the hook, a tag for the topic, cards for a count ("two products").
- **Chapter marker on each point** (`"kind": "chapter_marker"`, overlay `float`, anchor = the point's name or "number one", 1.8-3 s; gfx.json `"params": { "n": 1, "of": 3 }`). One per point, nothing else on screen with it. Up to three markers may come in a row (audit sameKindMax 3).
- **Body: one graphic every 12-20 s** (8-12 s under 5 min), with plain stretches (≤ 20 s).
- **Side text** (`"kind": "side_text"`): a head line + up to 3 lines (≤ 30 letters each), each on its word; sized 44-54 px. For a promise, a summary, "the pattern".
- **Impact word** (`"kind": "impact"`): one word (or two) 150-220 px, **one per point at most**; the word as said ("Price", "A-B testing").
- Names: `tag` with `variant: "name"` and the book / role in `sub`.
- Every graphic has a reason + score; never two graphic beats in a row.
- Camera: the camera rules alternate wide / punch at the look's level on the joins (the sentence starts); no push, no opener, no word steps.
- Sound: SFX thinned (≤ 10 a minute, nothing within 0.45 s of the last); music bed 28 dB under.

## Never
- Invented points or counts ("three reasons" only when three are said).
- Two impact words in one point; a chapter marker without a point.
- A full-screen diagram where a side text does the job (the dark-stage diagrams are not reproduced: use the M24 / M30 full-screen graphics only for a real mechanism).
