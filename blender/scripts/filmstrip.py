"""Filmstrip sheet: every Nth animatic frame on a dark tile, labelled with frame + time + beat colour bar.
usage: filmstrip.py <frames_dir> <out.png> <step> <per_row> <beats.json-ish: 'start:end:name:#hex,...'>"""
import os, sys
from PIL import Image, ImageDraw, ImageFont
src, out, step, per_row, beats = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
B = []
for b in beats.split(","):
    s, e, n, c = b.split(":")
    B.append((int(s), int(e), n, c))
files = sorted(f for f in os.listdir(src) if f.endswith(".png"))
picks = [f for i, f in enumerate(files) if i % step == 0] + ([files[-1]] if (len(files) - 1) % step else [])
tw, th = 162, 288
pad, lab = 6, 40
rows = (len(picks) + per_row - 1) // per_row
W = per_row * (tw + pad) + pad
H = rows * (th + lab + pad) + pad
sheet = Image.new("RGB", (W, H), (11, 11, 16))
d = ImageDraw.Draw(sheet)
f1 = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 15)
f2 = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 13)
for i, name in enumerate(picks):
    fr = int(name[2:6])
    x = pad + (i % per_row) * (tw + pad)
    y = pad + (i // per_row) * (th + lab + pad)
    tile = Image.new("RGBA", (tw, th), (42, 45, 54, 255))
    im = Image.open(os.path.join(src, name)).convert("RGBA").resize((tw, th), Image.LANCZOS)
    tile.alpha_composite(im)
    sheet.paste(tile.convert("RGB"), (x, y))
    beat = next((b for b in B if b[0] <= fr <= b[1]), None)
    if beat:
        d.rectangle([x, y + th, x + tw, y + th + 4], fill=beat[3])
        d.text((x + 4, y + th + 8), f"f{fr}  {(fr - 1) / 30:.2f}s", font=f1, fill=(242, 242, 244))
        d.text((x + 4, y + th + 24), beat[2], font=f2, fill=beat[3])
sheet.save(out)
print(out, sheet.size)
