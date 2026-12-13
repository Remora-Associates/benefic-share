"""Turn storyboards/<name>/board.json into a RUBRIC Storyboards pitch spec (stills flattened over a checkerboard).
python scripts/pitch_from_board.py <name> <pitch id> <total seconds>
"""
import json, os, re, sys
from PIL import Image, ImageDraw
name, pid, total = sys.argv[1], sys.argv[2], float(sys.argv[3])
base = os.path.join("storyboards", name)
b = json.load(open(os.path.join(base, "board.json"), encoding="utf-8"))
out = os.path.join(base, "pitch"); os.makedirs(out + "/frames", exist_ok=True)
def flat(src, dst):
    im = Image.open(src).convert("RGBA"); w, h = im.size
    bg = Image.new("RGBA", (w, h), (58, 58, 64, 255)); d = ImageDraw.Draw(bg); s = max(8, w // 34)
    for y in range(0, h, s):
        for x in range(0, w, s):
            if (x // s + y // s) % 2: d.rectangle([x, y, x + s - 1, y + s - 1], fill=(74, 74, 82, 255))
    bg.alpha_composite(im); bg.convert("RGB").save(dst, quality=92)
shots = []
for i, bt in enumerate(b["beats"]):
    m = re.search(r"f(\d+)(?:-(\d+))?", bt["time"])
    f0 = int(m.group(1)); f1 = int(m.group(2)) if m.group(2) else None
    img = f"frames/{i+1:02d}.jpg"; flat(os.path.join(base, bt["img"]), os.path.join(out, img))
    shots.append({"id": re.sub(r"[^a-z0-9]+", "-", bt["beat"].lower()).strip("-"), "title": bt["beat"], "image": img,
                  "_f0": f0, "_f1": f1, "caption": bt["desc"], "animate": bt.get("animate", bt["desc"]), "bullets": bt.get("bullets", [{"label": "See", "text": bt["desc"]}, {"label": "Timing", "text": bt["time"].replace("·", "/")}])})
# lengths: from frame ranges when given, else midpoints between the still frames
fps = 30
for i, s in enumerate(shots):
    if s["_f1"]:
        start, end = (s["_f0"] - 1) / fps, s["_f1"] / fps
    else:
        prev = shots[i-1]["_f0"] if i else 1; nxt = shots[i+1]["_f0"] if i + 1 < len(shots) else total * fps
        start = 0 if i == 0 else (prev + s["_f0"]) / 2 / fps; end = total if i + 1 == len(shots) else (s["_f0"] + nxt) / 2 / fps
    s["length"] = round(end - start, 2); s["t"] = round(min(max(s["_f0"] / fps, start), end), 2)
# the app needs every shot >= 0.5 s: clamp, then take the extra from the longer shots so the total stays the same
L = [max(0.5, s["length"]) for s in shots]
over = sum(L) - total
big = [i for i, v in enumerate(L) if v > 0.5]
while over > 0.005 and big:
    cut = over / len(big)
    for i in big:
        d = min(cut, L[i] - 0.5); L[i] -= d; over -= d
    big = [i for i, v in enumerate(L) if v > 0.5 + 1e-6]
t0 = 0
for s, v in zip(shots, L):
    s["length"] = round(v, 2); s["t"] = round(t0 + v / 2, 2); t0 += v
for s in shots:
    del s["_f0"], s["_f1"]
spec = {"id": pid, "title": b["title"] + " opener (Blender preview stills)", "aspect": "9:16", "captionLines": 3,
        "request": b["sub"] + "\nNotes: " + re.sub("<[^>]+>", "", b.get("notes", "")).replace("<br>", " "),
        "briefBullets": b.get("brief", []), "shots": shots}
json.dump(spec, open(os.path.join(out, "pitch.json"), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
print(os.path.abspath(os.path.join(out, "pitch.json")))
