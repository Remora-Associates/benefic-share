# The graphics library

Graphics come from the **beat map**: Claude marks the moments where something should be on screen (a number, a list, a name, a comparison), you approve the plan in the Studio's **Plan** tab, then each beat gets a template.

## Ask for what you want

Just say it, in your words:

- "Make the revenue bit a chart." → `chart-line` or `chart-area`
- "Show the three channels as bars." → `chart-bars` (or `3d-bars` for drama)
- "Who grew fastest should be a race." → `chart-race`
- "Turn my tips into a checklist." → `checklist`
- "Before and after for the old way vs the new way." → `before-after`
- "Email versus Instagram." → `versus`
- "Show the drop-off from views to buyers." → `funnel`
- "Make it look like an Instagram notification / a Google Doc / a Notion page / someone saving the reel." → `ig-notifications`, `doc-scroll`, `notion-page`, `phone-save`
- "A lower third with my name." → `hf-lt-clean-bar`, `hf-lt-kicker-name`, `hf-lt-soft-pill`, `hf-lt-accent-underline`
- "Pop an emoji next to 'money'." → `emoji-pop`
- "Make that number slam in in 3D." → `3d-stat`

Open the **Effects** page and filter by **Graphic template** to see every one moving. Each card shows the exact setting.

## Where it goes

Claude sets it in the job's `gfx\gfx.json`:

```
"graphics": {
  "B07": { "template": "chart-race", "title": "leads per week", "params": { "steps": ["2022", "2023", "2024"] } },
  "B09": { "template": "checklist", "title": "before you post" },
  "B11": { "template": "word", "params": { "entrance": "blur" } }
}
```

Then:

```
benefic gfx my-video --suggest   # a template per beat
benefic gfx my-video             # place, check, render, composite
```

## Rules the checks enforce

- **Every number on screen must be said** in that beat. A data item is "label + number": `"Instagram 40%"`, `"Jan 12"`. Avoid thousands commas ("10K", not "10,000").
- Graphics are moved off your face and inside the platform's safe area (Instagram, TikTok, Shorts buttons).
- Only the style's colours and fonts are allowed (design tokens).
- Charts, lists and comparisons read best as a **fullscreen / split** beat; in a 9:16 split keep labels short.

## Entrances

Any text template can take `"params": { "entrance": "blur" }` (words sharpen in) or `"scatter"` (letters fly in). Use them on one or two hero moments, not every beat.

## Words behind you

```
"B01": { "template": "word", "behind": true }
```

puts a big word behind your head (a person matte is computed on the GPU). The check fails it if more than 45 % of a word is hidden.

## Add more

- A HyperFrames registry block: `benefic gfx --import-hf <block>` (Claude reads it first).
- Something bespoke: Claude writes a custom template for that beat.
- After adding a template, run `benefic library` so it appears on the Effects page.
