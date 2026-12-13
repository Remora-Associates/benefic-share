"""Render the book turntable for one book folder.

Run (via scripts/blender.ps1, or directly):
  Z:\\BLENDER\\blender.exe -b --factory-startup -P render_book.py -- --book <books/slug> --out <renders/slug>
      [--aspect 16x9,9x16] [--cycles] [--preview] [--frames N] [--save-blend]

--preview : renders only the hero frame per aspect at full res (PNG with alpha) + a checkerboard composite.
Full run  : PNG RGBA frames -> ProRes 4444 .mov with alpha (<slug>_<aspect>.mov), frames deleted afterwards.
"""
import argparse
import os
import shutil
import subprocess
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import book_lib  # noqa: E402


def args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--book", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--aspect", default="16x9,9x16")
    p.add_argument("--cycles", action="store_true")
    p.add_argument("--preview", action="store_true")
    p.add_argument("--frames", type=int, default=0, help="limit frame count (testing)")
    p.add_argument("--save-blend", action="store_true")
    return p.parse_args(argv)


def checker_composite(png, out_png):
    """Hero still over a checkerboard, so transparency is visible at a glance."""
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-i", png, "-filter_complex",
           "[0:v]split[fg][s];[s]geq=lum='if(eq(mod(floor(X/32)+floor(Y/32),2),0),190,235)':cb=128:cr=128,"
           "format=rgb24[bg];[bg][fg]overlay=format=auto",
           "-frames:v", "1", out_png]
    subprocess.run(cmd, check=False)


def frame_at_angle(deg):
    """First frame where the book's turntable rotation reaches deg (90 = spine to camera, 180 = back)."""
    import math
    scene = bpy.context.scene
    rig = bpy.data.objects["BOOK_RIG"]
    for f in range(scene.frame_start, scene.frame_end + 1):
        scene.frame_set(f)
        if math.degrees(rig.rotation_euler[2]) >= deg:
            return f
    return scene.frame_end


def main():
    a = args()
    cfg = book_lib.load_config()
    slug = os.path.basename(os.path.normpath(a.book))
    os.makedirs(a.out, exist_ok=True)
    engine = "cycles" if a.cycles else "eevee"

    for aspect in [s.strip() for s in a.aspect.split(",") if s.strip()]:
        book = book_lib.build_scene(a.book, cfg, aspect, engine)
        scene = bpy.context.scene
        print(f"[book] {slug} {aspect}: W={book['W']*1000:.0f}mm H={book['H']*1000:.0f}mm "
              f"T={book['T']*1000:.0f}mm spine_img={book['spine'] is not None} back_img={book['back'] is not None}")
        if a.save_blend:
            bpy.ops.wm.save_as_mainfile(filepath=os.path.join(a.out, f"{slug}_{aspect}.blend"))

        if a.preview:
            hero = cfg["motion"]["hero_frame"]
            for label, frame in (("hero", hero), ("spine", frame_at_angle(90)), ("back", frame_at_angle(180))):
                scene.frame_set(frame)
                png = os.path.join(a.out, f"{slug}_{aspect}_{label}.png")
                scene.render.filepath = png
                bpy.ops.render.render(write_still=True)
                checker_composite(png, png.replace(".png", "_check.png"))
            continue

        frames_dir = os.path.join(a.out, f"_frames_{aspect}")
        shutil.rmtree(frames_dir, ignore_errors=True)
        os.makedirs(frames_dir)
        if a.frames:
            scene.frame_end = scene.frame_start + a.frames - 1
        scene.render.filepath = os.path.join(frames_dir, "f_")
        bpy.ops.render.render(animation=True)

        mov = os.path.join(a.out, f"{slug}_{aspect}.mov")
        cmd = ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(cfg["fps"]),
               "-start_number", str(scene.frame_start),
               "-i", os.path.join(frames_dir, "f_%04d.png"),
               "-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le",
               "-vendor", "apl0", "-alpha_bits", "16", mov]
        r = subprocess.run(cmd)
        if r.returncode == 0 and os.path.isfile(mov):
            shutil.rmtree(frames_dir, ignore_errors=True)
            print(f"[book] wrote {mov}")
        else:
            print(f"[book] ffmpeg failed, frames kept in {frames_dir}")


main()
