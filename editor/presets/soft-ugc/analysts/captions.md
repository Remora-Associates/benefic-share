# Analyst: captions (style "soft-ugc")

Caption look: font family/weight/case, size, position, words per caption, how words appear (pop per word / whole phrase / one word / karaoke), emphasis (colour, serif italic, bigger), outline/shadow/box, colours. Map to design.json "captions" (look, size, maxWords, maxChars, case, weight, stroke, shadow, box, position/y, color/nowColor/emphColor, emphStyle, emphScale) and design.json colors/fonts.

Look at (Read each image):
- presets/soft-ugc/reference/ref-1-sheet.jpg (1 frame every 4 s, timestamps)
- presets/soft-ugc/reference/ref-1-hook.jpg (first 6 s at 5 fps)
- presets/soft-ugc/reference/measure.json (the measured numbers; trust them over impressions, but say when the frames disagree)
- the current draft: presets/soft-ugc/*.json

Answer as JSON: {"findings": ["…what you see, with timestamps…"], "set": {"<file>.json": {<keys to set>}}, "cannot": ["effects the engine cannot do yet"], "confidence": "high|medium|low"}.
Never invent a number you cannot see or measure; say "unsure".
