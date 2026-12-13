# Read aloud (Piper)

The Listen button on a script page reads the chosen hook, then the script, with [FOOTNOTE n] and [SHOW: ...] cues left out.
It uses Piper (https://github.com/OHF-Voice/piper1-gpl), an open-source text-to-speech engine that runs on this computer, offline.

- `.venv/`   Piper's own Python environment (Python 3.10). Kept separate because onnxruntime crashes in the Anaconda Python.
- `voices/`  one `.onnx` + `.onnx.json` pair per voice. Every pair here shows up in the voice menu.
- `cache/`   finished audio, one file per script text and voice, so a second play is instant. Safe to delete any time.

Set it up again from the app folder:

    py -3.10 -m venv tts\.venv
    tts\.venv\Scripts\python -m pip install piper-tts
    cd tts\voices
    ..\.venv\Scripts\python -m piper.download_voices en_GB-alan-medium

More voices: https://huggingface.co/rhasspy/piper-voices (download by name the same way).
Without Piper the button falls back to the browser's built-in voice.
