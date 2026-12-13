# Analyst: captions (style "kallaway")

Caption look: font family/weight/case, size, position, words per caption, how words appear (pop per word / whole phrase / one word / karaoke), emphasis (colour, serif italic, bigger), outline/shadow/box, colours. Map to design.json "captions" (look, size, maxWords, maxChars, case, weight, stroke, shadow, box, position/y, color/nowColor/emphColor, emphStyle, emphScale) and design.json colors/fonts.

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
