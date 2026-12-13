"""Flap-reveal template ("Old books, new inbox" opener, variant 2): the book flies in from bottom-left flapping its
covers like wings, claps shut and swings upright to reveal the front cover (glint + stars), gives one last clap, then
rolls over and falls spine first out of the bottom.

Reuses book_lib (model, materials, lights) and arc_lib (hermite, glint, stars). Every number is in template.json.
The page block is split into two halves; each half + its board hinges at the spine (HINGE_F / HINGE_B).
"""
import json
import math
import os
import sys

import bpy
from mathutils import Euler, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
TPL = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(TPL, "book-turntable"))
sys.path.insert(0, os.path.join(TPL, "arc-throw"))
import arc_lib  # noqa: E402
import book_lib  # noqa: E402
from arc_lib import hermite  # noqa: E402

# bird frame: spine on top running into the screen (the body), covers spread left/right as wings
BIRD = Matrix(((0, -1, 0), (0, 0, 1), (-1, 0, 0)))


def load_config():
    with open(os.path.join(HERE, "template.json"), encoding="utf-8") as f:
        return json.load(f)


def _R(axis, deg):
    e = [0.0, 0.0, 0.0]
    e["xyz".index(axis)] = math.radians(deg)
    return Euler(e).to_matrix()


def pose(cfg, t, d):
    """Rig location, rig quaternion and per-wing angle (degrees) at time t (seconds)."""
    mo, a = cfg["motion"], cfg["arc"]
    h = lambda k: hermite(mo[k], t)
    sx = h("sx")
    sz = (a["z"] * (sx / a["x"]) ** 2 if sx < 0 else 0.0) + h("sz")
    y = h("depth")
    k = (d + y) / d  # keep the screen position whatever the depth
    bird = (_R("z", h("bird_yaw")) @ _R("y", h("bird_roll")) @ _R("x", h("bird_pitch")) @ BIRD).to_quaternion()
    up = (_R("z", h("up_yaw")) @ _R("y", h("up_roll")) @ _R("x", -h("up_tip"))).to_quaternion()
    m = min(1.0, max(0.0, h("mix")))
    q = bird.slerp(up, m)
    return (sx * k, y, sz * k), q, max(0.0, h("wing"))


def split_and_hinge(book, rig, cfg):
    W, H, T = book["W"], book["H"], book["T"]
    bcfg = book_lib.load_config()
    b, o = bcfg["book"]["board_m"], bcfg["book"]["overhang_m"]
    xh, yh, zh = W / 2, T / 2, H / 2
    eps, gap = 0.0003, 0.0006
    mats = list(bpy.data.objects["BOOK_front_board"].data.materials)
    page_rgb = [book_lib.srgb_to_linear(c * cfg["pages_inner_dim"]) for c in bcfg["materials"]["page_color"]]
    inner = book_lib.flat_material("MAT_PAGES_INNER", page_rgb, 0.9)
    mats = mats + [inner]  # index 5 = the faces where the book opens
    bpy.data.objects.remove(bpy.data.objects["BOOK_pages"])
    edge = {s: 4 for s in ("+x", "-z", "+z", "-y", "+y", "-x")}
    pf = book_lib.box("BOOK_pages_f", (-xh + b * 0.5, -yh + b + eps, -zh + o), (xh - o, -gap, zh - o),
                      {**edge, "+y": 5}, mats, bevel=0.0004, segments=2)
    pb = book_lib.box("BOOK_pages_b", (-xh + b * 0.5, gap, -zh + o), (xh - o, yh - b - eps, zh - o),
                      {**edge, "-y": 5}, mats, bevel=0.0004, segments=2)
    hinges = []
    for name, y, parts in (("HINGE_F", -yh + b, [bpy.data.objects["BOOK_front_board"], pf]),
                           ("HINGE_B", yh - b, [bpy.data.objects["BOOK_back_board"], pb])):
        e = bpy.data.objects.new(name, None)
        bpy.context.scene.collection.objects.link(e)
        e.parent = rig
        e.location = (-xh + b, y, 0)
        for p in parts:
            p.parent = e
            p.location = (xh - b, -y, 0)
        hinges.append(e)
    return hinges


def build_scene(book_dir, cfg):
    bcfg = book_lib.load_config()
    bcfg["fps"], bcfg["frames"] = cfg["fps"], cfg["frames"]
    bcfg["render"]["eevee_samples"] = cfg["render"]["eevee_samples"]
    bcfg["render"]["motion_blur_shutter"] = cfg["render"]["motion_blur_shutter"]
    cc = cfg["camera"]
    bcfg["camera"].update({"lens_mm": cc["lens_mm"], "sensor_height_mm": cc["sensor_height_mm"],
                           "fstop": cc["fstop"], "elevation_deg": 0})
    bcfg["camera"]["frame_height_m"]["9x16"] = cc["frame_height_m"]
    bcfg["aspects"]["9x16"] = cfg["aspect"]

    book_lib.reset()
    scene = bpy.context.scene
    scene.name = "FlapReveal"
    target = bpy.data.objects.new("TARGET", None)
    scene.collection.objects.link(target)
    rig = bpy.data.objects.new("BOOK_RIG", None)
    rig.rotation_mode = "QUATERNION"
    scene.collection.objects.link(rig)
    book = book_lib.read_book(book_dir, bcfg)
    book_lib.build_book(book, bcfg, rig)
    hf, hb = split_and_hinge(book, rig, cfg)

    lt = bcfg.get("lights", {})
    book_lib.add_area("LIGHT_key", (-0.9, -1.4, 0.7), 0.8, lt.get("key_w", 40), target)
    book_lib.add_area("LIGHT_fill", (1.1, -1.2, 0.1), 1.0, lt.get("fill_w", 14), target)
    book_lib.add_area("LIGHT_rim", (0.6, 0.8, 0.8), 0.5, lt.get("rim_w", 70), target)
    book_lib.add_area("LIGHT_top", (0.0, -0.2, 1.2), 0.6, lt.get("top_w", 14), target)
    book_lib.setup_world(scene)
    book_lib.setup_camera(scene, bcfg, "9x16", target)
    book_lib.setup_render(scene, bcfg, "eevee")
    target.location = (0, -0.35, 0)
    scene.camera.location = (0, -cc["frame_height_m"] * cc["lens_mm"] / cc["sensor_height_mm"], 0)
    scene.camera.constraints.clear()
    scene.camera.rotation_euler = (math.radians(90), 0, 0)
    scene.camera.data.dof.focus_object = rig

    d = -scene.camera.location[1]
    fps = cfg["fps"]
    prev = None
    for f in range(0, cfg["frames"] + 3):  # one extra each side so motion blur has data
        loc, q, wing = pose(cfg, (f - 1) / fps, d)
        if prev is not None and prev.dot(q) < 0:  # keep quaternion keys on one hemisphere (no blur flips)
            q.negate()
        prev = q.copy()
        rig.location, rig.rotation_quaternion = loc, q
        rig.keyframe_insert("location", frame=f)
        rig.keyframe_insert("rotation_quaternion", frame=f)
        hf.rotation_euler = (0, 0, math.radians(-wing))
        hb.rotation_euler = (0, 0, math.radians(wing))
        hf.keyframe_insert("rotation_euler", index=2, frame=f)
        hb.keyframe_insert("rotation_euler", index=2, frame=f)

    hero_loc, _, _ = pose(cfg, cfg["motion"]["hero_t"], d)
    arc_lib.add_glint(cfg)
    arc_lib.add_stars(cfg, hero_loc, book["T"])
    # stars shrink to ~0 but still leave a few faint pixels: hide them from the render outside their twinkle
    s = cfg["stars"]
    for i, (t0, *_rest) in enumerate(s["items"]):
        f0, f1 = 1 + int(t0 * fps) - 1, 1 + int((t0 + s["life_s"]) * fps) + 1
        for tag in "ab":
            ob = bpy.data.objects[f"STAR_{i}{tag}"]
            for f, hide in ((0, True), (f0, False), (f1, True)):
                ob.hide_render = hide
                ob.keyframe_insert("hide_render", frame=f)
    return book
