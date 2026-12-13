# Analyst: colour (style "soft-ugc")

Colour and finish: grade feel, warmth, saturation, contrast, grain, vignette, glow. Check the measured numbers against the frames. Map to grade.json (look, intensity, contrast, vignette, match target).

Look at (Read each image):
- presets/soft-ugc/reference/ref-1-sheet.jpg (1 frame every 4 s, timestamps)
- presets/soft-ugc/reference/ref-1-hook.jpg (first 6 s at 5 fps)
- presets/soft-ugc/reference/measure.json (the measured numbers; trust them over impressions, but say when the frames disagree)
- the current draft: presets/soft-ugc/*.json

Answer as JSON: {"findings": ["…what you see, with timestamps…"], "set": {"<file>.json": {<keys to set>}}, "cannot": ["effects the engine cannot do yet"], "confidence": "high|medium|low"}.
Never invent a number you cannot see or measure; say "unsure".
