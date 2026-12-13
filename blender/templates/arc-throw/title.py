"""Series title layer: one transparent PNG per frame. Each word fades up from blurred to sharp with a small rise,
staggered, then leaves the same way (upwards). First and last frames are empty, so the clip loops.

Run with normal Python (Pillow): python title.py <out_dir> [--frames 1,60,120]
"""
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
cfg = json.load(open(os.path.join(HERE, "template.json"), encoding="utf-8"))
T = cfg["title"]
W, H = cfg["aspect"]
FPS, N = cfg["fps"], cfg["frames"]
font = ImageFont.truetype(T["font"], T["size_px"])


def ease_out(u):
    u = min(max(u, 0.0), 1.0)
    return 1 - (1 - u) ** 3


def ease_in(u):
    u = min(max(u, 0.0), 1.0)
    return u ** 3


# layout: words with positions, line by line, centred
lines = cfg["series_title"]
space = font.getlength(" ")
asc, desc = font.getmetrics()
line_h = asc + desc
total_h = len(lines) * line_h + (len(lines) - 1) * T["line_gap_px"]
top = T["centre_y_px"] - total_h / 2
words = []
for li, line in enumerate(lines):
    ws = line.split(" ")
    widths = [font.getlength(w) for w in ws]
    x = (W - (sum(widths) + space * (len(ws) - 1))) / 2
    y = top + li * (line_h + T["line_gap_px"])
    for w, wd in zip(ws, widths):
        words.append((w, x, y))
        x += wd + space

PAD = 40


def word_sprite(text):
    """Word with a subtle vertical gradient: full colour on top half, fading toward 80% at the bottom."""
    wd = int(font.getlength(text)) + PAD * 2
    im = Image.new("RGBA", (wd, line_h + PAD * 2), (0, 0, 0, 0))
    mask = Image.new("L", im.size, 0)
    ImageDraw.Draw(mask).text((PAD, PAD), text, font=font, fill=255)
    r, g, b = T["colour"]
    grad = Image.new("RGBA", im.size)
    px = grad.load()
    for yy in range(im.size[1]):
        u = min(max((yy - PAD - line_h * 0.45) / (line_h * 0.55), 0), 1)
        f = 1 - 0.2 * u
        for xx in range(im.size[0]):
            px[xx, yy] = (int(r * f), int(g * f), int(b * f), 255)
    im.paste(grad, (0, 0), mask)
    return im


sprites = [word_sprite(w) for w, _, _ in words]


def frame(f):
    t = (f - 1) / FPS
    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    for i, ((w, x, y), spr) in enumerate(zip(words, sprites)):
        a_in = ease_out((t - T["in_start_s"] - i * T["stagger_s"]) / T["dur_s"])
        a_out = ease_in((t - T["out_start_s"] - i * T["stagger_s"]) / (T["dur_s"] * 0.9))
        vis = a_in * (1 - a_out)
        if vis <= 0.002:
            continue
        blur = T["blur_px"] * max(1 - a_in, a_out)
        dy = T["rise_px"] * (1 - a_in) - T["rise_px"] * a_out
        s = spr.filter(ImageFilter.GaussianBlur(blur)) if blur > 0.3 else spr
        alpha = s.getchannel("A").point(lambda v: int(v * vis))
        s = s.copy()
        s.putalpha(alpha)
        canvas.alpha_composite(s, (int(round(x - PAD)), int(round(y - PAD + dy))))
    return canvas


if __name__ == "__main__":
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    only = None
    if "--frames" in sys.argv:
        only = [int(v) for v in sys.argv[sys.argv.index("--frames") + 1].split(",")]
    for f in (only or range(1, N + 1)):
        frame(f).save(os.path.join(out, f"t_{f:04d}.png"), compress_level=1)
    print(f"[title] {len(only or range(N))} frames -> {out}")
