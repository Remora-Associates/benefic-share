"""Storyboard stills for 'flap-reveal' (9x16): the book flies in flapping its covers like wings, snaps shut
and turns to reveal the front cover (glint + stars), then tips back flat and drops out of frame.
Poses only, no animation.

Run: Z:\\BLENDER\\blender.exe -b --factory-startup -P stills.py [-- --only 01_enter,06_hero]
Book local axes (book_lib): x = across the cover (spine at -x), y = thickness (front cover at -y), z = height.
Each half (board + half the page block) hinges about a vertical line at the spine.
"""
import math
import os
import sys

import bpy
from mathutils import Euler, Matrix, Quaternion

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "templates", "arc-throw"))
sys.path.insert(0, os.path.join(ROOT, "templates", "book-turntable"))
import arc_lib  # noqa: E402
import book_lib  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
only = set(argv[argv.index("--only") + 1].split(",")) if "--only" in argv else None

cfg = arc_lib.load_config()
book = arc_lib.build_scene(os.path.join(ROOT, "books", "_sample"), cfg)
scene = bpy.context.scene
rig = bpy.data.objects["BOOK_RIG"]
rig.animation_data_clear()
scene.render.resolution_percentage = 50
scene.eevee.taa_render_samples = 32
scene.render.use_motion_blur = False
d = -scene.camera.location[1]

# ---- split the page block into two halves and hinge each half at the spine
W, H, T = book["W"], book["H"], book["T"]
bcfg = book_lib.load_config()
b, o = bcfg["book"]["board_m"], bcfg["book"]["overhang_m"]
xh, yh, zh = W / 2, T / 2, H / 2
eps = 0.0003
mats = list(bpy.data.objects["BOOK_front_board"].data.materials)
bpy.data.objects.remove(bpy.data.objects["BOOK_pages"])
gap = 0.0006
pf = book_lib.box("BOOK_pages_f", (-xh + b * 0.5, -yh + b + eps, -zh + o), (xh - o, -gap, zh - o),
                  {s: 4 for s in ("+x", "-z", "+z", "-y", "+y", "-x")}, mats, bevel=0.0004, segments=2)
pb = book_lib.box("BOOK_pages_b", (-xh + b * 0.5, gap, -zh + o), (xh - o, yh - b - eps, zh - o),
                  {s: 4 for s in ("+x", "-z", "+z", "-y", "+y", "-x")}, mats, bevel=0.0004, segments=2)


def hinge(name, y, parts):
    """Empty on the spine line (rig space); parts keep their place but now swing with it."""
    e = bpy.data.objects.new(name, None)
    scene.collection.objects.link(e)
    e.parent = rig
    e.location = (-xh + b, y, 0)
    for p in parts:
        p.parent = e
        p.location = (xh - b, -y, 0)
    return e


HF = hinge("HINGE_F", -yh + b, [bpy.data.objects["BOOK_front_board"], pf])
HB = hinge("HINGE_B", yh - b, [bpy.data.objects["BOOK_back_board"], pb])

# "bird" frame: spine on top running into the screen (the bird's body), covers spread left/right as wings.
# local x -> down, local y -> left, local z (spine length) -> away from camera. Pitch then tips the top toward camera.
BIRD = Matrix(((0, -1, 0), (0, 0, 1), (-1, 0, 0)))


def orient(yaw, pitch, roll, mix_upright=0.0, tip=0.0):
    """yaw/pitch/roll of the bird frame (degrees); mix_upright blends toward the upright, front-to-camera pose;
    tip tips the upright book back (degrees, 90 = lying flat, face up)."""
    bird = (Euler((0, 0, math.radians(yaw))).to_matrix() @ Euler((0, math.radians(roll), 0)).to_matrix()
            @ Euler((math.radians(pitch), 0, 0)).to_matrix() @ BIRD).to_quaternion()
    if mix_upright >= 1:  # upright book: yaw, then roll in the screen plane (-90 = spine at the bottom), then tip back
        return (Euler((0, 0, math.radians(yaw))).to_matrix() @ Euler((0, math.radians(roll), 0)).to_matrix()
                @ Euler((math.radians(-tip), 0, 0)).to_matrix()).to_quaternion()
    up = Euler((math.radians(-tip), 0, 0)).to_quaternion()
    q = bird.slerp(up, mix_upright) if mix_upright > 0 else bird
    return q


# label, sx, sz, depth_y, wing_deg (per side: 0 = shut, 90 = flat, >90 = up), yaw, pitch, roll, mix, tip, frame
ARC_X, ARC_Z = 0.34, -0.80


def arc_z(sx):
    return ARC_Z * (sx / ARC_X) ** 2


BEATS = [
    ("01_enter", -0.16, arc_z(-0.16), 0.55, 55, 10, 58, -24, 0, 0, 0),
    ("02_upstroke", -0.12, arc_z(-0.12) + 0.03, 0.25, 140, 8, 55, -16, 0, 0, 0),
    ("03_downstroke", -0.05, arc_z(-0.05) - 0.01, 0.0, 45, 5, 52, -8, 0, 0, 0),
    ("04_last_flap", 0.0, 0.02, -0.25, 150, 0, 50, 0, 0, 0, 0),
    ("05_reveal", 0.0, 0.01, -0.33, 20, 0, 50, 0, 0.6, 0, 0),
    ("06_hero", 0.0, 0.0, -0.35, 0, 0, 0, 0, 1.0, 0, 58),
    ("07_clap", 0.0, 0.005, -0.35, 42, -22, 0, -4, 1.0, 0, 0),
    ("08_roll", -0.01, -0.07, -0.33, 0, 12, 0, -55, 1.0, 8, 0),
    ("09_spine_drop", -0.02, -0.33, -0.28, 30, 18, 0, -92, 1.0, 18, 0),
]

out = os.path.join(HERE, "frames")
os.makedirs(out, exist_ok=True)
for label, sx, sz, y, wing, yaw, pitch, roll, mix, tip, frame in BEATS:
    if only and label not in only:
        continue
    scene.frame_set(frame)
    k = (d + y) / d
    rig.location = (sx * k, y, sz * k)
    rig.rotation_mode = "QUATERNION"
    rig.rotation_quaternion = orient(yaw, pitch, roll, mix, tip)
    HF.rotation_euler = (0, 0, math.radians(-wing))
    HB.rotation_euler = (0, 0, math.radians(wing))
    scene.render.filepath = os.path.join(out, f"{label}.png")
    bpy.ops.render.render(write_still=True)
    print("[sb]", label)
