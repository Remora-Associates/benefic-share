# motus, vendored into Benefic (M20)

- **Source:** https://github.com/kyleherbel/motus, v0.5.1 (= GitHub main on 2026-11-29: plugin.json + CHANGELOG compared), copied from `EDITOR\AI EMPLUYEE LAB\motus-main\motus-main\` (a ZIP download).
- **Licence:** MIT (`LICENSE`); bundled fonts SIL OFL 1.1 (`OFL.txt` beside them); style sounds and beds original, MIT (`LICENSE.md` beside them). Credit: Motus by Kyle Herbel.
- **Changes:** none to the code or the styles. `CLAUDE.md` and `AGENTS.md` were renamed `*.upstream.md` so their agent instructions are not loaded as Benefic's own.
- **How Benefic drives it:** `engine/lib/motus.mjs` writes a motus project in `projects/<job>/motus/` (the files motus's ingest + conform would write, made from Benefic's cut, voice, BiRefNet matte and YuNet framing) and runs `engine/bin/motus.mjs` with `MOTUS_STYLES` = this `styles/`, Benefic's ffmpeg on PATH and temp on Z:. motus's Apple Vision matte (`engine/swift`, `lib/vision.mjs`) is never used.
- **Updating:** replace this folder with a newer motus (keep the two renames and this file), then run `benefic motus styles` and the M20 test (`engine/test/m20-test.mjs`).
