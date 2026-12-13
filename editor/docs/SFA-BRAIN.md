# Short Form Academy brain in Benefic (B7, 2026-12-03)

The editing method from Kallaway's Short Form Academy lives in one shared brain:
`Z:\Remora Associates\CLAUDE CODE\OS SYSTEM\EDITOR\BRAINS\short-form-academy\brain\`

RUBRIC Scripts uses the same brain to write the scripts that Benefic edits.

- Read only the sections named below for the stage you are on.
- Never open the brain's `notes/` or `transcripts/` while editing. They exist only to check a citation.

## Who wins
1. The user's approved notes win first: `presets/RULES.md`, the style's `STYLE.md`, and `profile.json`.
2. A style's own look wins next. Stacked captions, the tiktok-style "no zooms" and the old-books look are deliberate choices.
3. The brain comes after those two. It beats Benefic's own defaults where they disagree, and fills the gaps they leave.
4. When the brain and a style disagree, follow the style and mention the difference once in the review note. Never "fix" a style toward the brain without the user's yes (hard rule 4: their notes make the rules).

## Stage → brain sections
| Stage (skill) | Read | What it adds |
|---|---|---|
| cut | `editing.md` §1, §3 steps 4–5, §4 | Best take per line, picked by expression, intonation and flow; on a tie keep the last clean take. No dead space before the first word. Trim breaths inside sentences, especially in the first half. Keep some breaths so it sounds human. Eyes-closed test. Cut fluff lines that drift off the one plot line. |
| beat map | `editing.md` §5–§7, §9; `hooks.md` §2 and §6 | **Hook:** switch every 1–2 s; first value hit in under 4 s; images through the first 10 s. **Body:** a switch every 3–5 s; motion every 2–3 s; naked A-roll no longer than about 2 s; layout change every 2–3 sentences. **Split screen:** about 50%, creator below. **Full screen** only for talking-only beats, hook line 2 and re-hook punches. Mark a **re-hook** every 20–30 s at "but" / "therefore". Use literal visuals: video > photo > text. Build 2–3 signature moments. |
| graphics / captions | `editing.md` §8, §9; `hooks.md` §7 | **Title text** from frame 1, about 3 words, not the spoken line, aligned with the visual. **Captions:** 2–3 words, 18 characters or fewer, never single words, at the neckline or just below the split, switching on the B-roll frame. Red arrows early only. 2–3 colours, 3 fonts. |
| grade | `editing.md` §3 step 3, §12.1 | Slight S-curve, slightly more contrast and exposure, no glowing skin. |
| sound | `editing.md` §10 | Two modes: **speed** (no music, no SFX) or **premium** (music low-passed under the voice, 2–3 drops per 60–90 s at pivots, SFX barely audible). Hook line 2 gets the metallic riser (`assets/sfx/kallaway/ES_Riser Metallic…`). Re-hook = music cut + push-in + quiet SFX + under-riser. |
| review | `editing.md` §14 (QA checklist), §12 (20 standards) | Run the checklist on the review render. Then run the silent watch and the eyes-closed listen. |
| export | `editing.md` §13 | −14 LUFS, true peak −1 dBTP or lower. Benefic masters to −1.5, which is stricter, so keep it. Match source fps. Captions burned in. |

## What the engine already measures
These need no reading; act on what the engine reports.
- **`benefic audit`.** It already checks the intro, intro pace, face stretches, text-led share, speaker share and the style gates. It now also gives `sfa-*` **warnings**, which never fail on their own:
  - `sfa-hook-text`: no title text on screen from frame 1.
  - `sfa-motion`: more than 5 s with no new moment and no move.
  - `sfa-captions`: caption phrases longer than 3 words or 18 characters. A style that sets more words, such as stacked, is exempt.
  - `sfa-length`: the cut is over 90 s.
  
  A style turns the warnings off with `presets/<style>/audit.json` `"sfa": false`.
- **Export loudness.** −14 LUFS / −1.5 dBTP, checked in the export.
- **Safe zones (M42).** The course gives no numbers, so Benefic's own are used.

## What Claude judges (no script can)
- Take choice by expression.
- Literal visuals.
- Emotion matching the claim.
- Ending ramps up.
- Silent watch and eyes-closed listen.
- Signature moments.

Write each judgement into the review note in one line, citing the brain tag, e.g. `[editing §5]`.

## Script cues from RUBRIC
- Since B6, each RUBRIC hook starts with `[SHOW: text "<title text>" over <visual hook>]`. That quoted text is the hook's **title text**. Use it for `gfx.json` `hook.lines` unless the style says otherwise.
- The visual after "over" is the hook's opening shot.
- Other `[SHOW]` / `[FOOTNOTE]` cues are placed as before (M35, `engine/lib/cues.mjs`).

## Sound packs from the course
- `assets/sfx/kallaway/`: 12 SFX (whooshes, the metallic and reverse risers, snap, cash register, lighter). They are in the SFX index with their roles; pinned roles are in `assets/sfx/roles.json`.
- `assets/music/kallaway/`: 37 tracks. **Read `LICENCE.md` there first.** They are for mood and testing only, not cleared for posting. Benefic never picks them by itself.

## Brand contrast (Remora kit)
A job on the `remora` kit follows `assets/kits/remora/CONTRAST.md`:
- **Title text:** an ink block with dark text.
- **Stated contrasts:** shown as the versus device, the belief struck through in muted, the reality in bold accent.
- **Colour pairs to avoid:** core purple `#581D5B` is never used as text on the dark ground (1.65:1), and light text never goes on an accent pill (2.78:1).
- **Accents:** one accent pop per frame.

The kit's `contrast` block holds these as data.
