"""Fast look at the drawings without Blender (iteration only; deliverables come from render_doodle.py).
python preview_pil.py <clip|all> <out_dir> [frames e.g. 1,3,5,40,83,87]"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import doodle_art as da
from clips import CLIPS

cfg = json.load(open(os.path.join(HERE, "template.json")))
names = list(CLIPS) if sys.argv[1] == "all" else sys.argv[1].split(",")
out = sys.argv[2]; os.makedirs(out, exist_ok=True)
frames = [int(x) for x in sys.argv[3].split(",")] if len(sys.argv) > 3 else [44]
W, H, SS = 960, 540, 2
for n in names:
    clip = CLIPS[n]
    lo, hi = da.bbox_all(clip, cfg)
    ctr = (lo + hi) / 2
    scale = min(W * cfg["fill_16x9"] / (hi[0] - lo[0]), H * 0.8 / (hi[1] - lo[1])) * SS
    for f in frames:
        im = Image.new("RGB", (W * SS, H * SS), (11, 11, 11))
        d = ImageDraw.Draw(im)
        for pts, rad, op in da.frame_strokes(clip, f, cfg):
            P = (pts - ctr) * [scale, -scale] + [W * SS / 2, H * SS / 2]
            c = int(242 * op)
            for i in range(len(P)):
                r = max(0.6, rad[min(i, len(rad) - 1)] * scale)
                d.ellipse([P[i][0] - r, P[i][1] - r, P[i][0] + r, P[i][1] + r], fill=(c, c, c))
                if i:
                    d.line([tuple(P[i - 1]), tuple(P[i])], fill=(c, c, c), width=int(2 * r))
        im.resize((W, H), Image.LANCZOS).save(os.path.join(out, f"{n}_f{f:03d}.png"))
    print(n, "ok")
