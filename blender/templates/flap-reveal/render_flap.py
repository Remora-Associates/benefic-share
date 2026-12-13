"""Render the flap-reveal opener for one book.

Z:\\BLENDER\\blender.exe -b --factory-startup -P render_flap.py -- --book <books/slug> --out <renders/slug> [--preview 10,30,...] [--save-blend] [--mov]

Full run writes (the user's deliverable: transparent PNG sequence, no title):
  <slug>_flap_png/<slug>_0001.png ...   RGBA frames
  <slug>_flap_9x16_preview.mp4          H.264 on a dark backdrop, for a quick look
  <slug>_flap_9x16.mov                  ProRes 4444 with alpha (only with --mov)
--preview renders only those frames over a checkerboard as <slug>_flap_fNNNN_check.png.
"""
import argparse
import os
import shutil
import subprocess
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import flap_lib  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
p = argparse.ArgumentParser()
p.add_argument("--book", required=True)
p.add_argument("--out", required=True)
p.add_argument("--preview", default="")
p.add_argument("--save-blend", action="store_true")
p.add_argument("--mov", action="store_true")
p.add_argument("--animatic", action="store_true", help="storyboard animatic: every frame at 40%% res into --out")
a = p.parse_args(argv)

cfg = flap_lib.load_config()
slug = os.path.basename(os.path.normpath(a.book))
os.makedirs(a.out, exist_ok=True)
book = flap_lib.build_scene(a.book, cfg)
scene = bpy.context.scene
print(f"[flap] {slug}: W={book['W']*1000:.0f}mm T={book['T']*1000:.0f}mm frames={cfg['frames']}")
if a.save_blend:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(a.out, f"{slug}_flap.blend"))

work = os.path.join(a.out, "_flap_work")
shutil.rmtree(work, ignore_errors=True)
os.makedirs(work)


def run(cmd):
    r = subprocess.run(cmd)
    if r.returncode != 0:
        raise SystemExit(f"[flap] failed: {' '.join(cmd[:3])}")


if a.animatic:
    # storyboard animatic: every frame, low res and few samples (about 1 min), then a scrub video and a filmstrip
    scene.render.resolution_percentage = 40
    scene.eevee.taa_render_samples = 12
    frames_dir = os.path.join(a.out, "animatic_frames")
    shutil.rmtree(frames_dir, ignore_errors=True)
    scene.render.filepath = os.path.join(frames_dir, "f_")
    bpy.ops.render.render(animation=True)
    fps = str(cfg["fps"])
    font = "C\\:/Windows/Fonts/arialbd.ttf"
    seq = os.path.join(frames_dir, "f_%04d.png")
    w, h = [int(v * 0.4) for v in cfg["aspect"]]
    lab = (f"drawtext=fontfile='{font}':text='f%{{eif\\:n+1\\:d}}   %{{eif\\:n/{fps}\\:d}}.%{{eif\\:mod(n*100/{fps},100)\\:d\\:2}} s'"
           f":x=14:y=14:fontsize=22:fontcolor=white@0.85")
    run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", f"color=c=0x2a2d36:s={w}x{h}:r={fps}",
         "-framerate", fps, "-start_number", "1", "-i", seq, "-filter_complex",
         f"[0:v][1:v]overlay=format=auto:shortest=1,{lab},format=yuv420p",
         "-c:v", "libx264", "-crf", "18", "-movflags", "+faststart", os.path.join(a.out, "animatic.mp4")])
    # half-speed copy so the motion is easy to judge
    run(["ffmpeg", "-y", "-loglevel", "error", "-i", os.path.join(a.out, "animatic.mp4"), "-vf", "setpts=2*PTS",
         "-c:v", "libx264", "-crf", "18", "-movflags", "+faststart", os.path.join(a.out, "animatic_half_speed.mp4")])
    print(f"[flap] animatic written to {a.out}")
    raise SystemExit(0)

if a.preview:
    for f in [int(v) for v in a.preview.split(",")]:
        scene.frame_set(f)
        src = os.path.join(work, f"f_{f:04d}.png")
        scene.render.filepath = src
        bpy.ops.render.render(write_still=True)
        run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-filter_complex",
             "[0:v]split[fg][s];[s]geq=lum='if(eq(mod(floor(X/40)+floor(Y/40),2),0),60,75)':cb=128:cr=128,format=rgb24[bg];"
             "[bg][fg]overlay=format=auto", "-frames:v", "1", os.path.join(a.out, f"{slug}_flap_f{f:04d}_check.png")])
    shutil.rmtree(work, ignore_errors=True)
    print(f"[flap] preview frames written to {a.out}")
    raise SystemExit(0)

scene.render.filepath = os.path.join(work, "f_")
bpy.ops.render.render(animation=True)

fps = str(cfg["fps"])
w, h = cfg["aspect"]
png_dir = os.path.join(a.out, f"{slug}_flap_png")
shutil.rmtree(png_dir, ignore_errors=True)
os.makedirs(png_dir)
for name in sorted(os.listdir(work)):
    shutil.copy2(os.path.join(work, name), os.path.join(png_dir, f"{slug}_{name[2:6]}.png"))
seq = os.path.join(png_dir, f"{slug}_%04d.png")

if a.mov:
    run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", fps, "-start_number", "1", "-i", seq,
         "-vf", "format=yuva444p10le", "-c:v", "prores_ks", "-profile:v", "4444", "-vendor", "apl0", "-alpha_bits", "16",
         os.path.join(a.out, f"{slug}_flap_9x16.mov")])

mp4 = os.path.join(a.out, f"{slug}_flap_9x16_preview.mp4")
run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", f"color=c=0x15161c:s={w}x{h}:r={fps}",
     "-framerate", fps, "-start_number", "1", "-i", seq,
     "-filter_complex", "[0:v][1:v]overlay=format=auto:shortest=1,format=yuv420p",
     "-c:v", "libx264", "-crf", "16", "-preset", "slow", "-movflags", "+faststart", mp4])
shutil.rmtree(work, ignore_errors=True)
print(f"[flap] wrote {png_dir} ({len(os.listdir(png_dir))} frames)")
print(f"[flap] wrote {mp4}")
