# Analyst: pacing (style "soft-ugc")

Pacing and structure: cuts per minute, shot length, hook in the first 2 s, how tight pauses are, length. Map to beatmap.json limits and note cut-tightness for the cut stage.

Look at (Read each image):
- presets/soft-ugc/reference/ref-1-sheet.jpg (1 frame every 4 s, timestamps)
- presets/soft-ugc/reference/ref-1-hook.jpg (first 6 s at 5 fps)
- presets/soft-ugc/reference/measure.json (the measured numbers; trust them over impressions, but say when the frames disagree)
- the current draft: presets/soft-ugc/*.json

Answer as JSON: {"findings": ["…what you see, with timestamps…"], "set": {"<file>.json": {<keys to set>}}, "cannot": ["effects the engine cannot do yet"], "confidence": "high|medium|low"}.
Never invent a number you cannot see or measure; say "unsure".
