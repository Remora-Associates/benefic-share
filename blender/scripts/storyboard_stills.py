"""Render low-cost preview stills of chosen frames from a .blend and tile them into one contact sheet.

Run:
  Z:\\BLENDER\\blender.exe -b <file.blend> -P scripts/storyboard_stills.py -- --frames 1,45,90,135,180 --out <storyboards/name/frames>
      [--labels "Arrive,Hero,Spine,Back,Settle"] [--scale 50] [--samples 16]

Writes <out>/beat_<n>.png for each frame and <out>/../contact-sheet.png (frames side by side, labelled,
over a checkerboard so transparency shows).
"""
import argparse
import os
import subprocess
import sys

import bpy

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
p = argparse.ArgumentParser()
p.add_argument("--frames", required=True)
p.add_argument("--out", required=True)
p.add_argument("--labels", default="")
p.add_argument("--scale", type=int, default=50)
p.add_argument("--samples", type=int, default=16)
a = p.parse_args(argv)

scene = bpy.context.scene
scene.render.resolution_percentage = a.scale
if scene.render.engine == "CYCLES":
    scene.cycles.samples = a.samples
elif hasattr(scene, "eevee"):
    scene.eevee.taa_render_samples = a.samples
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"

os.makedirs(a.out, exist_ok=True)
frames = [int(f) for f in a.frames.split(",")]
labels = [s.strip() for s in a.labels.split(",")] if a.labels else []
pngs = []
for i, f in enumerate(frames):
    scene.frame_set(f)
    path = os.path.join(a.out, f"beat_{i + 1:02d}_f{f:04d}.png")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    pngs.append(path)

# Tile: each still over a checkerboard, with "n. label (frame f)" drawn on top, then hstack.
font = "C\\:/Windows/Fonts/arialbd.ttf"
inputs, chains = [], []
for i, (path, f) in enumerate(zip(pngs, frames)):
    inputs += ["-i", path]
    text = f"{i + 1}. {labels[i] if i < len(labels) else ''} (f{f})".replace(":", "\\:").replace("'", "")
    chains.append(
        f"[{i}:v]split[fg{i}][s{i}];"
        f"[s{i}]geq=lum='if(eq(mod(floor(X/24)+floor(Y/24),2),0),190,235)':cb=128:cr=128,format=rgb24[bg{i}];"
        f"[bg{i}][fg{i}]overlay=format=auto,"
        f"drawtext=fontfile='{font}':text='{text}':fontsize=28:fontcolor=white:box=1:boxcolor=black@0.6:"
        f"boxborderw=10:x=16:y=16[t{i}]")
stack = "".join(f"[t{i}]" for i in range(len(pngs)))
graph = ";".join(chains) + f";{stack}hstack=inputs={len(pngs)}" if len(pngs) > 1 else ";".join(chains).rsplit("[t0]", 1)[0]
sheet = os.path.join(os.path.dirname(os.path.normpath(a.out)), "contact-sheet.png")
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *inputs, "-filter_complex", graph, "-frames:v", "1", sheet])
print(f"[storyboard] contact sheet: {sheet}")
