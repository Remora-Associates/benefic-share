"""Benefic M15: cut & voice precision helpers (ideas from ghost-editor, MIT; rewritten for Benefic).

  python precision.py vad   AUDIO OUT.json [--min-pause 0.7] [--threshold 0.5]
      silero-vad v6 (MIT, the 2 MB ONNX model ships inside the pip package; no download): speech islands that don't
      depend on mic gain or the noise floor. Out: {duration, islands:[{a,b}], raw:[{a,b}], probs (32 ms), hop}.

  python precision.py parts AUDIO PARTS.json OUT.json [--model large-v3-turbo] [--language en] [--device auto]
      Transcribe every [a, b] part ON ITS OWN (faster-whisper, model loaded once, no conditioning on earlier text).
      A whole-file transcriber hears "the one who doesn't fe- | the one who doesn't feel" as one clean sentence;
      decoded part by part the restart shows up as two parts opening with the same words.
      Out: {model, parts:[{a, b, text, words:[{w, a, b, p}]}]} in AUDIO seconds.

  python precision.py eyesheet VIDEO SCAN.json SPEC.json OUT.jpg
      The eyes at every cut edge, for a person to look at: SPEC = {"vf": "transpose=2", "tiles": [[label, frame], ...]};
      each tile = the band across both eyes (from the scan's landmarks) at that proxy frame.
"""
import argparse, json, os, re, subprocess, sys, time

_BENEFIC = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
os.environ.setdefault("HF_HOME", os.path.join(_BENEFIC, "engine", "py", "models"))
os.environ.setdefault("TORCH_HOME", os.path.join(_BENEFIC, "engine", "py", "models", "torch"))
_TMP = os.path.join(_BENEFIC, ".cache", "tmp")
os.makedirs(_TMP, exist_ok=True)
for _k in ("TEMP", "TMP", "TMPDIR"):
    os.environ[_k] = os.environ.get(_k) if (os.environ.get(_k) or "").lower().startswith(_BENEFIC[:2].lower()) else _TMP

import numpy as np

SR = 16000
WIN = 512  # silero v6 window at 16 kHz = 32 ms
# whisper's silence hallucinations (English): dropped when a part decodes to one of these and nothing else
HALL = re.compile(r"^\W*(thanks? (you )?for watching|thank you\.?|subtitles? by.*|please subscribe.*|you|bye\.?|\.+)\W*$", re.I)


def read16k(path, ffmpeg):
    x = np.frombuffer(subprocess.run([ffmpeg, "-v", "error", "-nostdin", "-i", path, "-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                                     capture_output=True, check=True).stdout, np.float32).copy()
    if not len(x):
        sys.exit(f"no audio in {path}")
    return x


def cmd_vad(a):
    from silero_vad import load_silero_vad
    from silero_vad.utils_vad import get_speech_timestamps_from_probs
    import torch
    torch.set_num_threads(2)
    x = read16k(a.audio, a.ffmpeg)
    t0 = time.time()
    model = load_silero_vad(onnx=True)
    model.reset_states()
    xt = torch.from_numpy(x); p = []
    with torch.no_grad():
        for i in range(0, len(xt), WIN):
            ch = xt[i:i + WIN]
            if len(ch) < WIN:
                ch = torch.nn.functional.pad(ch, (0, WIN - len(ch)))
            p.append(float(model(ch, SR)))
    ts = get_speech_timestamps_from_probs(p, sampling_rate=SR, threshold=a.threshold, min_speech_duration_ms=120,
                                          min_silence_duration_ms=100, speech_pad_ms=0, return_seconds=False, audio_length_samples=len(x))
    raw = [[t["start"] / SR, t["end"] / SR] for t in ts]
    isl = []
    for s, e in raw:
        if isl and s - isl[-1][1] < a.min_pause:
            isl[-1][1] = e
        else:
            isl.append([s, e])
    r3 = lambda v: round(float(v), 3)
    out = {"model": "silero-vad v6 (onnx)", "threshold": a.threshold, "minPause": a.min_pause, "duration": r3(len(x) / SR),
           "seconds": round(time.time() - t0, 2), "hop": WIN / SR,
           "raw": [{"a": r3(s), "b": r3(e)} for s, e in raw], "islands": [{"a": r3(s), "b": r3(e)} for s, e in isl],
           "probs": [round(v, 3) for v in p]}
    json.dump(out, open(a.out, "w", encoding="utf-8"))
    print(json.dumps({"islands": len(isl), "raw": len(raw), "speech": r3(sum(e - s for s, e in isl)), "seconds": out["seconds"]}))


def cmd_parts(a):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from transcribe import add_cuda_dll_dirs
    add_cuda_dll_dirs()
    import torch
    from faster_whisper import WhisperModel
    device = a.device if a.device != "auto" else ("cuda" if torch.cuda.is_available() else "cpu")
    compute = "float16" if device == "cuda" else "int8"
    x = read16k(a.audio, a.ffmpeg)
    parts = json.load(open(a.parts, encoding="utf-8"))
    t0 = time.time()
    model = WhisperModel(a.model, device=device, compute_type=compute)
    out = []
    for pa, pb in parts:
        i0, i1 = max(0, int(pa * SR)), min(len(x), int(pb * SR))
        seg = x[i0:i1]
        if len(seg) < SR * 0.12:
            out.append({"a": pa, "b": pb, "text": "", "words": []}); continue
        # 0.3 s of silence on both sides: whisper drops speech that starts on the first sample
        pad = np.zeros(int(0.3 * SR), np.float32)
        segs, _ = model.transcribe(np.concatenate([pad, seg, pad]), language=a.language, beam_size=5, word_timestamps=True,
                                   condition_on_previous_text=False, temperature=(0.0, 0.2), vad_filter=False,
                                   initial_prompt="Umm, so, uh, I mean, I-I think, let me, let me start again.")
        words, texts = [], []
        for s in segs:
            if s.no_speech_prob > 0.8 or HALL.match(s.text.strip()):
                continue
            texts.append(s.text.strip())
            for w in s.words or []:
                words.append({"w": w.word.strip(), "a": round(i0 / SR + w.start - 0.3, 3), "b": round(i0 / SR + w.end - 0.3, 3), "p": round(w.probability, 3)})
        out.append({"a": pa, "b": pb, "text": " ".join(texts), "words": words})
    json.dump({"model": a.model, "device": device, "seconds": round(time.time() - t0, 1), "parts": out}, open(a.out, "w", encoding="utf-8"), ensure_ascii=False)
    print(json.dumps({"parts": len(out), "seconds": round(time.time() - t0, 1)}))


def cmd_eyesheet(a):
    from PIL import Image, ImageDraw
    scan = json.load(open(a.scan, encoding="utf-8")); F = scan["frames"]
    spec = json.load(open(a.spec, encoding="utf-8")); tiles = [t for t in spec["tiles"] if F.get(str(t[1]), {}).get("eyes")]
    if not tiles:
        print(json.dumps({"tiles": 0})); return
    W, H = scan["w"], scan["h"]; vf = spec.get("vf", "")
    want = sorted({t[1] for t in tiles}); img = {}
    for c0 in range(0, len(want), 40):
        grp = want[c0:c0 + 40]
        sel = "+".join(f"eq(n\\,{n})" for n in grp)
        raw = subprocess.run([a.ffmpeg, "-v", "error", "-nostdin", "-i", a.video, "-vf", f"select='{sel}'" + (f",{vf}" if vf else ""), "-fps_mode", "passthrough",
                              "-pix_fmt", "rgb24", "-f", "rawvideo", "-"], capture_output=True)
        if raw.returncode != 0:   # BE1 low: an ffmpeg failure was ignored (blank / missing tiles, no error)
            sys.exit(f"eyesheet: ffmpeg failed ({raw.returncode}): {raw.stderr.decode('utf-8', 'replace').strip()[-300:]}")
        fr = np.frombuffer(raw.stdout, np.uint8)[: (len(raw.stdout) // (H * W * 3)) * H * W * 3].reshape(-1, H, W, 3)
        for n, im in zip(grp, fr): img[n] = im
    TW, TH, cols = 200, 64, 8
    sheet = Image.new("RGB", (cols * (TW + 2), ((len(tiles) + cols - 1) // cols) * (TH + 2)), (40, 40, 40))
    for k, (label, n) in enumerate(tiles):
        if n not in img: continue
        f = F[str(n)]; rx, ry, lx, ly = f["eyes"]; d = f["d"]
        y = (ry + ly) / 2; box = (int(rx - 0.5 * d), int(y - 0.3 * d), int(lx + 0.5 * d), int(y + 0.3 * d))
        t = Image.fromarray(img[n]).crop(box).resize((TW, TH))
        dr = ImageDraw.Draw(t); dr.rectangle([0, 0, TW, 11], fill=(0, 0, 0)); dr.text((2, 0), str(label), fill=(255, 220, 0))
        sheet.paste(t, ((k % cols) * (TW + 2), (k // cols) * (TH + 2)))
    sheet.save(a.out, quality=88)
    print(json.dumps({"tiles": len(tiles)}))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    v = sub.add_parser("vad"); v.add_argument("audio"); v.add_argument("out")
    v.add_argument("--min-pause", type=float, default=0.7); v.add_argument("--threshold", type=float, default=0.5)
    p = sub.add_parser("parts"); p.add_argument("audio"); p.add_argument("parts"); p.add_argument("out")
    p.add_argument("--model", default="large-v3-turbo"); p.add_argument("--language", default=None); p.add_argument("--device", default="auto")
    e = sub.add_parser("eyesheet"); e.add_argument("video"); e.add_argument("scan"); e.add_argument("spec"); e.add_argument("out")
    for s in (v, p, e):
        s.add_argument("--ffmpeg", default="ffmpeg")
    a = ap.parse_args()
    {"vad": cmd_vad, "parts": cmd_parts, "eyesheet": cmd_eyesheet}[a.cmd](a)


if __name__ == "__main__":
    main()
