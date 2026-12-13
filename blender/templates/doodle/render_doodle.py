r"""Render a doodle clip.
Z:\BLENDER\blender.exe -b --factory-startup -P render_doodle.py -- --clip dude-tv --out <dir> [--aspect 16x9,9x16]
   [--animatic]   every frame at 40%%, then animatic.mp4 (dark bg, frame numbers) + filmstrip (every 3rd frame)
   [--save-blend]
Full run writes per aspect: <clip>_<aspect>_png/ (RGBA), <clip>_<aspect>.mov (ProRes 4444 alpha),
<clip>_<aspect>_preview.mp4 (on dark grey)."""
import argparse
import os
import shutil
import subprocess
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import doodle_lib  # noqa: E402
from clips import CLIPS  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
p = argparse.ArgumentParser()
p.add_argument("--clip", required=True)
p.add_argument("--out", required=True)
p.add_argument("--aspect", default="16x9,9x16")
p.add_argument("--animatic", action="store_true")
p.add_argument("--save-blend", action="store_true")
a = p.parse_args(argv)
cfg = doodle_lib.load_config()
clip = CLIPS[a.clip]
a.out = os.path.abspath(a.out)
os.makedirs(a.out, exist_ok=True)
FPS = str(cfg["fps"])


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        print(r.stderr[-2000:])
        raise SystemExit("[doodle] ffmpeg failed")


for aspect in a.aspect.split(","):
    tag = f"{clip.name}_{aspect}"
    doodle_lib.build_scene(clip, cfg, aspect)
    sc = bpy.context.scene
    if a.save_blend:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(a.out, f"{tag}.blend"))
    frames = os.path.join(a.out, f"{tag}_{'animatic' if a.animatic else 'png'}")
    shutil.rmtree(frames, ignore_errors=True)
    if a.animatic:
        sc.render.resolution_percentage = 40
    sc.render.filepath = os.path.join(frames, f"{tag}_")
    bpy.ops.render.render(animation=True)
    seq = os.path.join(frames, f"{tag}_%04d.png")
    bg = "color=c=0x1b1b1f:s={}x{}:r={}".format(*[int(v * (0.4 if a.animatic else 1)) for v in cfg["aspects"][aspect]], FPS)
    if a.animatic:
        num = r"drawtext=fontfile='C\:/Windows/Fonts/arial.ttf':text='f%{frame_num}':start_number=1:x=10:y=10:fontsize=22:fontcolor=0xff7a00"
        run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", bg, "-framerate", FPS, "-i", seq,
             "-filter_complex", f"[0][1]overlay=shortest=1,{num}", "-c:v", "libx264", "-pix_fmt", "yuv420p",
             os.path.join(a.out, f"{tag}_animatic.mp4")])
        run(["ffmpeg", "-y", "-v", "error", "-i", os.path.join(a.out, f"{tag}_animatic.mp4"), "-vf",
             "setpts=2*PTS", "-c:v", "libx264", "-pix_fmt", "yuv420p", os.path.join(a.out, f"{tag}_animatic_half_speed.mp4")])
        cols = 6 if aspect == "16x9" else 10
        run(["ffmpeg", "-y", "-v", "error", "-i", os.path.join(a.out, f"{tag}_animatic.mp4"), "-vf",
             rf"select='not(mod(n\,3))',scale={'384:-2' if aspect == '16x9' else '216:-2'},tile={cols}x{-(-30 // cols)}:padding=4:color=0x0b0b10",
             "-frames:v", "1", os.path.join(a.out, f"{tag}_filmstrip.png")])
    else:
        run(["ffmpeg", "-y", "-v", "error", "-framerate", FPS, "-i", seq, "-c:v", "prores_ks", "-profile:v", "4444",
             "-pix_fmt", "yuva444p10le", "-vendor", "apl0", os.path.join(a.out, f"{tag}.mov")])
        run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", bg, "-framerate", FPS, "-i", seq,
             "-filter_complex", "[0][1]overlay=shortest=1", "-c:v", "libx264", "-pix_fmt", "yuv420p",
             os.path.join(a.out, f"{tag}_preview.mp4")])
    print(f"[doodle] {tag} done")
