"""Storyboard stills for 'Old books, new inbox' (9x16 arc fly-through). Poses only, no animation.

Run: Z:\\BLENDER\\blender.exe -b --factory-startup -P stills.py
Each pose is given in SCREEN space at the focal plane (sx, sz in metres, frame = 0.506 x 0.9, centre = 0,0)
plus depth y (negative = closer to camera). World x/z are scaled so the book lands where the screen
position says, whatever the depth.
"""
import math
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "templates", "book-turntable"))
import book_lib  # noqa: E402

cfg = book_lib.load_config()
cfg["camera"]["frame_height_m"]["9x16"] = 0.9
cfg["camera"]["elevation_deg"] = 0
book_lib.build_scene(os.path.join(ROOT, "books", "_sample"), cfg, "9x16", "eevee")

scene = bpy.context.scene
rig = bpy.data.objects["BOOK_RIG"]
rig.animation_data_clear()
d = 0.9 * cfg["camera"]["lens_mm"] / cfg["camera"]["sensor_height_mm"]  # camera distance

scene.render.resolution_percentage = 50
scene.eevee.taa_render_samples = 32
scene.render.use_motion_blur = False

# beat: (label, sx, sz, depth_y, turn_deg, bank_deg)   bank = in-plane tilt, top leans outward from the arc centre (left side leans left, right side leans right)
# The arc: a parabola through dead centre (0, 0) and the two bottom corners just off frame (+-0.34, -0.80).
ARC_X, ARC_Z = 0.34, -0.80


def arc_z(sx):
    return ARC_Z * (sx / ARC_X) ** 2


def bank(sx):  # wheel-like tilt: about a third of the arc's slope angle, top leaning away from centre
    return 0.35 * math.degrees(math.atan(2 * -ARC_Z * sx / ARC_X ** 2))


# beat: (label, sx, depth_y, turn_deg)
BEATS = [
    ("01_enter", -0.22, 0.60, -55),
    ("02_rise", -0.12, 0.20, -25),
    ("03_apex_spine", -0.01, -0.30, 100),
    ("04_apex_back", 0.00, -0.35, 200),
    ("05_hero_front", 0.01, -0.35, 352),
    ("06_fall", 0.12, -0.10, 395),
    ("07_exit", 0.22, -0.45, 430),
]
POSES = [(lb, sx, arc_z(sx), y, turn, bank(sx)) for lb, sx, y, turn in BEATS]

out = os.path.join(HERE, "frames")
os.makedirs(out, exist_ok=True)
for label, sx, sz, y, turn, bank in POSES:
    k = (d + y) / d
    rig.location = (sx * k, y, sz * k)
    rig.rotation_euler = (0, math.radians(bank), math.radians(turn))
    scene.render.filepath = os.path.join(out, f"{label}.png")
    bpy.ops.render.render(write_still=True)
    print("[sb]", label)

