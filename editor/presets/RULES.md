# Rules for every style

Rules that hold for EVERY video, whatever the style. `benefic brief <job>` prints them, so Claude reads them on every job
without opening this file. Per-style rules live in `presets/<style>/STYLE.md` (and its JSON files); a style's rule wins
over a rule here only when the style says so.

How rules get here: a note the user approves with "make it a rule" that applies to every style is rewritten into this
list (rewrite the line that covers it, never stack a contradicting one), then logged with
`benefic bake <job> --note <id> --file presets/RULES.md --rule "…"`. Keep each rule one line, a bullet, in plain words.

## Rules
