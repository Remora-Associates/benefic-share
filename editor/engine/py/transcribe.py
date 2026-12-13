"""Benefic M2: WhisperX transcription with word-level alignment.

Usage:
  python transcribe.py AUDIO OUT.json [--model large-v3] [--language en] [--device auto]
                       [--compute auto] [--batch 8] [--prompt "names..."] [--no-verbatim]

Writes {engine, model, language, device, words:[{i,text,start,end,p}], segments:[{start,end,text,words:[i0,i1]}]}.
Progress lines go to stderr as "PROGRESS <stage>".
"""
import argparse, json, os, sys, time

# Keep model downloads and temp files on the Benefic drive even when run directly (C: is nearly full).
_BENEFIC = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
os.environ.setdefault("HF_HOME", os.path.join(_BENEFIC, "engine", "py", "models"))
os.environ.setdefault("TORCH_HOME", os.path.join(_BENEFIC, "engine", "py", "models", "torch"))
_TMP = os.path.join(_BENEFIC, ".cache", "tmp")
os.makedirs(_TMP, exist_ok=True)
for _k in ("TEMP", "TMP", "TMPDIR"):
    os.environ[_k] = os.environ.get(_k) if (os.environ.get(_k) or "").lower().startswith(_BENEFIC[:2].lower()) else _TMP


def say(msg):
    print(f"PROGRESS {msg}", file=sys.stderr, flush=True)


def add_cuda_dll_dirs():
    """Windows: make cuDNN/cuBLAS DLLs shipped inside torch / nvidia wheels visible to CTranslate2."""
    if os.name != "nt":
        return
    cands = []
    try:
        import torch  # noqa: F401
        cands.append(os.path.join(os.path.dirname(torch.__file__), "lib"))
    except Exception:
        pass
    site = os.path.join(sys.prefix, "Lib", "site-packages", "nvidia")
    if os.path.isdir(site):
        for sub in os.listdir(site):
            b = os.path.join(site, sub, "bin")
            if os.path.isdir(b):
                cands.append(b)
    for c in cands:
        if os.path.isdir(c):
            try:
                os.add_dll_directory(c)
            except Exception:
                pass
            os.environ["PATH"] = c + os.pathsep + os.environ.get("PATH", "")


# Prompt that nudges Whisper to keep fillers and false starts (needed to find retakes later).
VERBATIM = "Umm, so, uh, I mean, like, you know. Okay so, I-I think, hmm, let me, let me start again."


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("audio"); ap.add_argument("out")
    ap.add_argument("--model", default="large-v3")
    ap.add_argument("--language", default=None)
    ap.add_argument("--device", default="auto")
    ap.add_argument("--compute", default="auto")
    ap.add_argument("--batch", type=int, default=8)
    ap.add_argument("--prompt", default="")
    ap.add_argument("--no-verbatim", action="store_true")
    a = ap.parse_args()

    add_cuda_dll_dirs()
    import warnings
    # pyannote warns that torchcodec can't find FFmpeg 4-7 DLLs; harmless (WhisperX decodes audio itself).
    warnings.filterwarnings("ignore", message=r"(?s).*torchcodec.*")
    warnings.filterwarnings("ignore", category=UserWarning, module=r"pyannote\..*")
    import torch
    import whisperx

    device = a.device
    if device == "auto":
        device = "cuda" if torch.cuda.is_available() else "cpu"
    compute = a.compute if a.compute != "auto" else ("float16" if device == "cuda" else "int8")

    prompt = " ".join(p for p in [a.prompt.strip(), "" if a.no_verbatim else VERBATIM] if p)
    t0 = time.time()
    say(f"loading model {a.model} on {device} ({compute})")
    asr_options = {"initial_prompt": prompt or None, "suppress_numerals": False}
    try:
        model = whisperx.load_model(a.model, device, compute_type=compute, language=a.language, asr_options=asr_options)
    except TypeError:
        model = whisperx.load_model(a.model, device, compute_type=compute, language=a.language)

    say("loading audio")
    audio = whisperx.load_audio(a.audio)
    dur = len(audio) / 16000.0

    say(f"transcribing {dur:.1f}s")
    result = model.transcribe(audio, batch_size=a.batch, language=a.language)
    lang = result.get("language") or a.language or "en"
    del model
    if device == "cuda":
        torch.cuda.empty_cache()

    say(f"aligning words ({lang})")
    model_a, meta = whisperx.load_align_model(language_code=lang, device=device)
    aligned = whisperx.align(result["segments"], model_a, meta, audio, device, return_char_alignments=False)

    words, segments = [], []
    for seg in aligned.get("segments", []):
        i0 = len(words)
        for w in seg.get("words", []):
            text = (w.get("word") or "").strip()
            if not text:
                continue
            words.append({
                "text": text,
                "start": w.get("start"),
                "end": w.get("end"),
                "p": round(float(w["score"]), 3) if w.get("score") is not None else None,
            })
        if len(words) > i0:
            segments.append({"start": seg.get("start"), "end": seg.get("end"), "text": (seg.get("text") or "").strip(), "words": [i0, len(words) - 1]})

    # Words the aligner couldn't place (often numbers/symbols): interpolate between neighbours.
    n = len(words)
    k = 0
    while k < n:
        if words[k]["start"] is None or words[k]["end"] is None:
            j = k
            while j < n and (words[j]["start"] is None or words[j]["end"] is None):
                j += 1
            left = words[k - 1]["end"] if k > 0 else (segments[0]["start"] if segments else 0.0)
            right = words[j]["start"] if j < n else min(dur, (left or 0) + 0.4 * (j - k))
            left = left or 0.0
            span = max(0.0, (right or left) - left)
            step = span / (j - k) if j > k else 0
            for m in range(k, j):
                words[m]["start"] = round(left + step * (m - k), 3)
                words[m]["end"] = round(left + step * (m - k + 1), 3)
                words[m]["interpolated"] = True
            k = j
        else:
            k += 1
    for idx, w in enumerate(words):
        w["i"] = idx
        w["start"] = round(float(w["start"]), 3)
        w["end"] = round(max(float(w["end"]), w["start"] + 0.01), 3)

    out = {
        "engine": "whisperx", "model": a.model, "language": lang, "device": device, "compute": compute,
        "prompt": prompt, "duration": round(dur, 3), "seconds": round(time.time() - t0, 1),
        "words": words, "segments": segments,
    }
    tmp = a.out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    os.replace(tmp, a.out)
    say(f"done {len(words)} words in {out['seconds']}s")


if __name__ == "__main__":
    main()
