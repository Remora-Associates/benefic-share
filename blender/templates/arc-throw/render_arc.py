"""Render the arc-throw opener for one book.

Z:\\BLENDER\\blender.exe -b --factory-startup -P render_arc.py -- --book <books/slug> --out <renders/slug> [--preview 30,70,110,150,180] [--save-blend]

Full run writes:
  <slug>_arc_9x16.mov          ProRes 4444 with alpha (book + title), for editing
  <slug>_arc_9x16_preview.mp4  H.264 on a dark backdrop, for quick viewing on a phone
--preview renders only those frames (book + title over a checkerboard) as <slug>_arc_fNNNN_check.png.
"""
import argparse
import os
import shutil
import subprocess
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import arc_lib  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
p = argparse.ArgumentParser()
p.add_argument("--book", required=True)
p.add_argument("--out", required=True)
p.add_argument("--preview", default="")
p.add_argument("--save-blend", action="store_true")
p.add_argument("--title", action="store_true", help="burn the series title in (default: off, user adds it in their editor)")
p.add_argument("--mov", action="store_true", help="also write a ProRes 4444 .mov (default: PNG sequence only)")
a = p.parse_args(argv)

cfg = arc_lib.load_config()
slug = os.path.basename(os.path.normpath(a.book))
os.makedirs(a.out, exist_ok=True)
book = arc_lib.build_scene(a.book, cfg)
scene = bpy.context.scene
print(f"[arc] {slug}: W={book['W']*1000:.0f}mm T={book['T']*1000:.0f}mm frames={cfg['frames']}")
if a.save_blend:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(a.out, f"{slug}_arc.blend"))

work = os.path.join(a.out, "_arc_work")
shutil.rmtree(work, ignore_errors=True)
os.makedirs(os.path.join(work, "book"))
title_dir = os.path.join(work, "title")


def run(cmd):
    r = subprocess.run(cmd)
    if r.returncode != 0:
        raise SystemExit(f"[arc] failed: {' '.join(cmd[:3])}")


if a.preview:
    frames = [int(v) for v in a.preview.split(",")]
    for f in frames:
        scene.frame_set(f)
        scene.render.filepath = os.path.join(work, "book", f"f_{f:04d}.png")
        bpy.ops.render.render(write_still=True)
    run(["python", os.path.join(HERE, "title.py"), title_dir, "--frames", a.preview])
    for f in frames:
        out = os.path.join(a.out, f"{slug}_arc_f{f:04d}_check.png")
        run(["ffmpeg", "-y", "-loglevel", "error", "-i", os.path.join(work, "book", f"f_{f:04d}.png"),
             "-i", os.path.join(title_dir, f"t_{f:04d}.png"), "-filter_complex",
             "[0:v]split[fg][s];[s]geq=lum='if(eq(mod(floor(X/40)+floor(Y/40),2),0),60,75)':cb=128:cr=128,format=rgb24[bg];"
             "[bg][fg]overlay=format=auto[b];[b][1:v]overlay=format=auto", "-frames:v", "1", out])
    shutil.rmtree(work, ignore_errors=True)
    print(f"[arc] preview frames written to {a.out}")
    raise SystemExit(0)

scene.render.filepath = os.path.join(work, "book", "f_")
bpy.ops.render.render(animation=True)

fps = str(cfg["fps"])
book_seq = os.path.join(work, "book", "f_%04d.png")
w, h = cfg["aspect"]
if a.title:
    run(["python", os.path.join(HERE, "title.py"), title_dir])
    title_seq = os.path.join(title_dir, "t_%04d.png")
    layers = ["-framerate", fps, "-i", book_seq, "-framerate", fps, "-i", title_seq]
    combine = "[0:v][1:v]overlay=format=auto"
else:
    layers = ["-framerate", fps, "-i", book_seq]
    combine = "[0:v]null"

# Main deliverable: transparent PNG sequence <slug>_arc_png/<slug>_0001.png ...
png_dir = os.path.join(a.out, f"{slug}_arc_png")
shutil.rmtree(png_dir, ignore_errors=True)
os.makedirs(png_dir)
if a.title:
    run(["ffmpeg", "-y", "-loglevel", "error", *layers, "-filter_complex", combine + ",format=rgba",
         "-start_number", "1", os.path.join(png_dir, f"{slug}_%04d.png")])
else:
    for name in sorted(os.listdir(os.path.join(work, "book"))):
        n = name[2:6]
        shutil.copy2(os.path.join(work, "book", name), os.path.join(png_dir, f"{slug}_{n}.png"))

if a.mov:
    run(["ffmpeg", "-y", "-loglevel", "error", *layers, "-filter_complex", combine + ",format=yuva444p10le",
         "-c:v", "prores_ks", "-profile:v", "4444", "-vendor", "apl0", "-alpha_bits", "16",
         os.path.join(a.out, f"{slug}_arc_9x16.mov")])

# Quick-look preview on a dark backdrop
mp4 = os.path.join(a.out, f"{slug}_arc_9x16_preview.mp4")
pre = combine.replace("[0:v]", "[1:v]").replace("[1:v]overlay", "[2:v]overlay") if a.title else "[1:v]null"
run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", f"color=c=0x15161c:s={w}x{h}:r={fps}", *layers,
     "-filter_complex", f"{pre}[fg];[0:v][fg]overlay=format=auto:shortest=1,format=yuv420p",
     "-c:v", "libx264", "-crf", "16", "-preset", "slow", "-movflags", "+faststart", mp4])
shutil.rmtree(work, ignore_errors=True)
print(f"[arc] wrote {png_dir} ({len(os.listdir(png_dir))} frames)")
print(f"[arc] wrote {mp4}")
