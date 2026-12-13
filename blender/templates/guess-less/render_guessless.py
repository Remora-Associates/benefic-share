"""Render the Guess Less opener for one campaign card.

Z:\\BLENDER\\blender.exe -b --factory-startup -P render_guessless.py -- [--title "Xmas Gifting Email"]
    [--category "Seasonal & Calendar"] [--num "No. 35"] [--params my.json] [--set key.path=value ...]
    [--slug name] [--out dir] [--preview 10,40,52,62,72,90,110] [--pct 100] [--mov] [--save-blend]

--params    JSON file merged over template.json (same keys), e.g. {"card": {"title": "..."}, "fonts": {"title": "..."}}
--set       one key at a time, value parsed as JSON: --set frames=150 --set colours.card=[1,1,1]
Default out: renders/guess-less/<slug>/
Full run writes <slug>_png/<slug>_0001.png... (RGBA), <slug>_9x16_preview.mp4 (dark backdrop), and with --mov a ProRes 4444 .mov.
--preview renders only those frames as <slug>_fNNNN_check.png over a checkerboard.
"""
import argparse
import os
import re
import shutil
import subprocess
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import guessless_lib as lib  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
p = argparse.ArgumentParser()
p.add_argument("--title", default=None)
p.add_argument("--category", default=None)
p.add_argument("--num", default=None)
p.add_argument("--params", default=None)
p.add_argument("--set", action="append", default=[])
p.add_argument("--slug", default=None)
p.add_argument("--out", default=None)
p.add_argument("--preview", default="")
p.add_argument("--pct", type=int, default=100)
p.add_argument("--mov", action="store_true")
p.add_argument("--save-blend", action="store_true")
a = p.parse_args(argv)

cfg = lib.load_config(a.params, a.set)
for key, val in (("title", a.title), ("category", a.category), ("num", a.num)):
    if val:
        cfg["card"][key] = val
slug = a.slug or re.sub(r"[^a-z0-9]+", "-", cfg["card"]["title"].lower()).strip("-")
out = a.out or os.path.join(lib.ROOT, "renders", "guess-less", slug)
os.makedirs(out, exist_ok=True)

scene = lib.build_scene(cfg)
scene.render.resolution_percentage = a.pct
print(f"[gl] {slug}: '{cfg['card']['title']}' / {cfg['card']['category']} / {cfg['card']['num']} frames={cfg['frames']}")
if a.save_blend:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, f"{slug}.blend"))

work = os.path.join(out, "_work")
shutil.rmtree(work, ignore_errors=True)
os.makedirs(work)


def run(cmd):
    if subprocess.run(cmd).returncode != 0:
        raise SystemExit(f"[gl] failed: {' '.join(cmd[:3])}")


if a.preview:
    for f in [int(v) for v in a.preview.split(",")]:
        scene.frame_set(f)
        src = os.path.join(work, f"f_{f:04d}.png")
        scene.render.filepath = src
        bpy.ops.render.render(write_still=True)
        run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-filter_complex",
             "[0:v]split[fg][s];[s]geq=lum='if(eq(mod(floor(X/40)+floor(Y/40),2),0),60,75)':cb=128:cr=128,format=rgb24[bg];"
             "[bg][fg]overlay=format=auto", "-frames:v", "1", os.path.join(out, f"{slug}_f{f:04d}_check.png")])
    shutil.rmtree(work, ignore_errors=True)
    print(f"[gl] preview frames written to {out}")
    raise SystemExit(0)

scene.render.filepath = os.path.join(work, "f_")
bpy.ops.render.render(animation=True)

fps = str(cfg["fps"])
w, h = [int(v * a.pct / 100) // 2 * 2 for v in cfg["aspect"]]
png_dir = os.path.join(out, f"{slug}_png")
shutil.rmtree(png_dir, ignore_errors=True)
os.makedirs(png_dir)
for name in sorted(os.listdir(work)):
    shutil.copy2(os.path.join(work, name), os.path.join(png_dir, f"{slug}_{name[2:6]}.png"))
seq = os.path.join(png_dir, f"{slug}_%04d.png")
if a.mov:
    run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", fps, "-start_number", "1", "-i", seq,
         "-vf", "format=yuva444p10le", "-c:v", "prores_ks", "-profile:v", "4444", "-vendor", "apl0", "-alpha_bits", "16",
         os.path.join(out, f"{slug}_9x16.mov")])
mp4 = os.path.join(out, f"{slug}_9x16_preview.mp4")
run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", f"color=c=0x15161c:s={w}x{h}:r={fps}",
     "-framerate", fps, "-start_number", "1", "-i", seq,
     "-filter_complex", "[0:v][1:v]overlay=format=auto:shortest=1,format=yuv420p",
     "-c:v", "libx264", "-crf", "16", "-movflags", "+faststart", mp4])
shutil.rmtree(work, ignore_errors=True)
print(f"[gl] wrote {png_dir} ({len(os.listdir(png_dir))} frames)")
print(f"[gl] wrote {mp4}")
