# Analyst: layout (style "kallaway")

Framing and layout: talking head size/position, split screens, full-screen graphics, B-roll share, safe areas, where graphics sit. Map to beatmap.json (maxGraphicShare, maxGraphicsPerMin, minCleanGap, maxBareStretch) and to notes on layouts the engine lacks.

Look at (Read each image):
- presets/kallaway/reference/ref-1-sheet.jpg (1 frame every 3 s, timestamps)
- presets/kallaway/reference/ref-1-hook.jpg (first 6 s at 5 fps)
- presets/kallaway/reference/ref-2-sheet.jpg (1 frame every 3 s, timestamps)
- presets/kallaway/reference/ref-2-hook.jpg (first 6 s at 5 fps)
- presets/kallaway/reference/ref-3-sheet.jpg (1 frame every 4 s, timestamps)
- presets/kallaway/reference/ref-3-hook.jpg (first 6 s at 5 fps)
- presets/kallaway/reference/ref-4-sheet.jpg (1 frame every 5 s, timestamps)
- presets/kallaway/reference/ref-4-hook.jpg (first 6 s at 5 fps)
- presets/kallaway/reference/ref-5-sheet.jpg (1 frame every 4 s, timestamps)
- presets/kallaway/reference/ref-5-hook.jpg (first 6 s at 5 fps)
- presets/kallaway/reference/ref-6-sheet.jpg (1 frame every 4 s, timestamps)
- presets/kallaway/reference/ref-6-hook.jpg (first 6 s at 5 fps)
- presets/kallaway/reference/ref-7-sheet.jpg (1 frame every 3 s, timestamps)
- presets/kallaway/reference/ref-7-hook.jpg (first 6 s at 5 fps)
- presets/kallaway/reference/ref-8-sheet.jpg (1 frame every 3 s, timestamps)
- presets/kallaway/reference/ref-8-hook.jpg (first 6 s at 5 fps)
- presets/kallaway/reference/ref-9-sheet.jpg (1 frame every 5 s, timestamps)
- presets/kallaway/reference/ref-9-hook.jpg (first 6 s at 5 fps)
- presets/kallaway/reference/ref-10-sheet.jpg (1 frame every 3 s, timestamps)
- presets/kallaway/reference/ref-10-hook.jpg (first 6 s at 5 fps)
- presets/kallaway/reference/ref-11-sheet.jpg (1 frame every 4 s, timestamps)
- presets/kallaway/reference/ref-11-hook.jpg (first 6 s at 5 fps)
- presets/kallaway/reference/ref-12-sheet.jpg (1 frame every 3 s, timestamps)
- presets/kallaway/reference/ref-12-hook.jpg (first 6 s at 5 fps)
- presets/kallaway/reference/measure.json (the measured numbers; trust them over impressions, but say when the frames disagree)
- the current draft: presets/kallaway/*.json

Answer as JSON: {"findings": ["…what you see, with timestamps…"], "set": {"<file>.json": {<keys to set>}}, "cannot": ["effects the engine cannot do yet"], "confidence": "high|medium|low"}.
Never invent a number you cannot see or measure; say "unsure".
