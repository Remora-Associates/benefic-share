# Analyst: layout (style "soft-ugc")

Framing and layout: talking head size/position, split screens, full-screen graphics, B-roll share, safe areas, where graphics sit. Map to beatmap.json (maxGraphicShare, maxGraphicsPerMin, minCleanGap, maxBareStretch) and to notes on layouts the engine lacks.

Look at (Read each image):
- presets/soft-ugc/reference/ref-1-sheet.jpg (1 frame every 4 s, timestamps)
- presets/soft-ugc/reference/ref-1-hook.jpg (first 6 s at 5 fps)
- presets/soft-ugc/reference/measure.json (the measured numbers; trust them over impressions, but say when the frames disagree)
- the current draft: presets/soft-ugc/*.json

Answer as JSON: {"findings": ["…what you see, with timestamps…"], "set": {"<file>.json": {<keys to set>}}, "cannot": ["effects the engine cannot do yet"], "confidence": "high|medium|low"}.
Never invent a number you cannot see or measure; say "unsure".
