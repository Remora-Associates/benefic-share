"""Render the Hot Take opener with your own words / colours / font / timing.

Z:\\BLENDER\\blender.exe -b --factory-startup -P render_hottake.py -- [--text "HOT/TAKE"] [--font path] [--params my.json]
    [--set key.path=value ...] [--slug name] [--out dir] [--preview 7,30,58,90] [--pct 100] [--mov] [--save-blend]

--text      lines split on "/" (default from template.json: HOT/TAKE)
--params    JSON file merged over template.json (same keys), e.g. {"text": {"lines": ["COLD", "TAKE"]}}
--set       one key at a time, value parsed as JSON: --set fire.flame_emission=90 --set frames=150
Default out: renders/hot-take/<slug>/
Full run writes <slug>_png/<slug>_0001.png... (RGBA), <slug>_9x16_preview.mp4 (dark backdrop), and with --mov a ProRes 4444 .mov.
--preview renders only those frames (simulation still steps through every frame before them) as <slug>_fNNNN_check.png.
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
import hottake_lib as lib  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
p = argparse.ArgumentParser()
p.add_argument("--text", default=None)
p.add_argument("--font", default=None)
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
if a.text:
    cfg["text"]["lines"] = [s.strip() for s in a.text.split("/") if s.strip()]
if a.font:
    cfg["text"]["font"] = a.font
slug = a.slug or re.sub(r"[^a-z0-9]+", "-", " ".join(cfg["text"]["lines"]).lower()).strip("-")
out = a.out or os.path.join(lib.ROOT, "renders", "hot-take", slug)
os.makedirs(out, exist_ok=True)
cache = os.path.join(lib.ROOT, "cache", "hot-take", slug)
shutil.rmtree(cache, ignore_errors=True)  # replay cache is per text; stale caches give the wrong smoke

scene = lib.build_scene(cfg, cache)
scene.render.resolution_percentage = a.pct
print(f"[ht] {slug}: lines={cfg['text']['lines']} frames={cfg['frames']} font={cfg['text']['font']}")
if a.save_blend:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, f"{slug}.blend"))

work = os.path.join(out, "_work")
shutil.rmtree(work, ignore_errors=True)
os.makedirs(work)


def run(cmd):
    if subprocess.run(cmd).returncode != 0:
        raise SystemExit(f"[ht] failed: {' '.join(cmd[:3])}")


if a.preview:
    want = sorted(int(v) for v in a.preview.split(","))
    for f in range(1, max(want) + 1):
        scene.frame_set(f)  # replay caches (fluid + GN simulation) advance by stepping frames in order
        if f in want:
            src = os.path.join(work, f"f_{f:04d}.png")
            scene.render.filepath = src
            bpy.ops.render.render(write_still=True)
            run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-filter_complex",
                 "[0:v]split[fg][s];[s]geq=lum='if(eq(mod(floor(X/40)+floor(Y/40),2),0),60,75)':cb=128:cr=128,format=rgb24[bg];"
                 "[bg][fg]overlay=format=auto", "-frames:v", "1", os.path.join(out, f"{slug}_f{f:04d}_check.png")])
            print("[ht] preview", f)
    shutil.rmtree(work, ignore_errors=True)
    print(f"[ht] preview frames written to {out}")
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
print(f"[ht] wrote {png_dir} ({len(os.listdir(png_dir))} frames)")
print(f"[ht] wrote {mp4}")
