# Brief: ab-compare-example

> **NOT APPROVED: storyboard stage.** Written 2026-12-12 as the B12 example; on 2026-12-13 Matthew made A vs B the **next
> Blender template** (queued in `docs/LOG.md`), starting from this brief. Nothing is built or rendered until Matthew
> approves the beats (storyboard gate). No template folder exists for it.

**For:** the opener of any comparison reel (e.g. the Hot Take "most A/B tests teach nothing", an offer-vs-offer reel) ·
**Asked:** 2026-12-12 (B12 example) · **Status:** next template (queued 2026-12-13), beats not approved
**Length:** 4 s @ 30 fps (120 f), same as the other series openers · **Aspect:** 9x16 · **Background:** transparent PNG sequence; both cards in frame from frame 1 (rule 2026-12-13), empty last frame
**Swappable per export:** label A, label B (default "A" / "B"), image A, image B (e.g. two email screenshots), accent colour, `reveal` = none | A | B
**Mood / pace:** quick, a little tense; it asks "which one?" and does not answer it

## Beat role in the video (required, B12)
| Field | Answer |
|---|---|
| Role | **visual hook** (export with `reveal=none`). The `reveal=A/B` export is a second role: **re-hook punch** at the payoff |
| Brain tag | hooks §6 Graphic/Text Overlays: "A vs B Comparison Graphics" [LegoDB]; format A vs B (vs C) [formats-ideas #8, 6.4 20:00]; spoken brick 9 Comparison [hooks §5] |
| Where it sits | 0.0-4.0 s, over the spoken hook "Some people send A, others send B. Which is correct?" style line |
| What the words say over it | spoken = the comparison; title text names the two options; the visual shows exactly those two (hooks §2 max alignment) |
| Frame 1 shows | both cards already in frame, mid-slide (each about two-thirds in from its edge), labels visible: no blank first frame (rule 2026-12-13) |
| First readable image | frame 12 = 0.4 s (both cards and labels fully readable). Inside 10 s: yes |
| Longest still stretch | none; every beat moves (drift or float in holds), longest beat 1.0 s |
| 9:16 safe box | cards and labels inside x 60-930, y 220-1440; card centres at y ~800 (focus band 640-960) |
| Visual hook map row | `docs/VISUAL-HOOK-MAP.md` gap rank 1, A vs B Comparison Graphics |

## The winner is hidden in the hook (decided by Matthew 2026-12-13)
The hook's job is a curiosity loop (hooks §1). Showing the winner in the first 4 s answers the question the video asks,
so the **default export (`reveal=none`) never shows the winner**. The winner is a **separate payoff export**
(`reveal=A` or `reveal=B`) placed at the payoff / re-hook later in the video. Both exports come from one render job.
Rule source: `docs/VISUAL-HOOK-MAP.md` §4.

## What we take from each ref
- No refs yet. House motion style from `saas-animation/references/style-rules.md` (one curve per move, fast then slow,
  important thing centre). The Tristan Jones "A / B offer boxes with a tiny grey vs" idea is noted, not copied.

## Open choices (defaults used until the user says otherwise)
- Look: 3D cards (thin rounded slabs, screenshot as the face) vs the doodle style. Default: 3D cards.
- Winner mark in `reveal` exports: green tick + loser desaturates and tips back. Default colour: the client's accent if given.
- Title text: added in Benefic, not baked in (same as the other openers).
