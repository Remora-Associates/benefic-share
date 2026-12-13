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


def ss(t, a, b):
    """Smootherstep 0..1 between a and b (zero velocity and acceleration at both ends)."""
    if t <= a:
        return 0.0
    if t >= b:
        return 1.0
    u = (t - a) / (b - a)
    return u * u * u * (u * (6 * u - 15) + 10)


def sstep(t, a, b):
    """Cubic smoothstep: gets going sooner than smootherstep (used for the turn so it visibly starts with the close)."""
    if t <= a:
        return 0.0
    if t >= b:
        return 1.0
    u = (t - a) / (b - a)
    return u * u * (3 - 2 * u)


def ease_out(t, a, b):
    """Starts moving at once and settles at b (used so the turn hands over to the hero drift without a dead stop)."""
    if t <= a:
        return 0.0
    if t >= b:
        return 1.0
    u = (t - a) / (b - a)
    return 1 - (1 - u) ** 3


def soft_sq(t, t0, soft):
    """tau^2 from t0 with the acceleration faded in over `soft` seconds (no jolt at the start)."""
    tau = t - t0
    if tau <= 0:
        return 0.0
    te = tau - soft * (1 - math.exp(-tau / soft))
    return te * te


def pose(cfg, t, d):
    """Rig location, rig quaternion and per-wing angle (degrees) at time t (seconds)."""
    a, p, fl, bo, cl, fa = cfg["arc"], cfg["path"], cfg["flap"], cfg["body"], cfg["clap"], cfg["fall"]
    # wing cycle: continuous phase, warped so the downstroke (phase 0..pi) runs quicker than the upstroke
    ph = 2 * math.pi * fl["hz"] * t + fl["phase0"]
    phw = ph - fl["warp"] * math.cos(ph)
    # the clap: from the top of the last upstroke the covers swing down and keep accelerating until they slap shut
    # (ease-in, fastest at contact), then a tiny rebound. Before close_s the wings just flap.
    c0, c1 = fl["close_s"]
    if t < c0:
        wing = fl["mid_deg"] + fl["amp_deg"] * math.cos(phw)
    elif t < c1:
        u = (t - c0) / (c1 - c0)
        wing = (fl["mid_deg"] + fl["amp_deg"]) * (1 - u ** fl["close_power"])
    else:
        wing = 0.0
    r0, r1 = fl["rebound_s"]
    if r0 < t < r1:
        wing += fl["rebound_deg"] * math.sin(math.pi * (t - r0) / (r1 - r0)) ** 2
    flying = 1 - ss(t, c0, c1)
    wing += cl["open_deg"] * (math.sin(math.pi * min(1, max(0, (t - cl["start_s"]) / (cl["end_s"] - cl["start_s"])))) ** 2)
    wing += fa["covers_open_deg"] * ss(t, *fa["covers_open_s"])

    # path: the arc, plus a lift on every downstroke, a slow hero float, then gravity
    sx = hermite(p["sx"], t)
    arc = lambda v: a["z"] * (v / a["x"]) ** 2 if v < 0 else 0.0
    ta = p.get("arc_until_s", 0)
    if "sz" in p:  # one throw-like curve for the whole height (rise to the snap, fall into the hero spot)
        sz = hermite(p["sz"], t)
    elif t < ta:
        sz = arc(sx)
    else:
        # past ta the climb keeps its momentum up to the snap, then falls back into the hero spot.
        # The first key continues the arc exactly (same height and vertical speed), so there is no seam.
        e = 1e-3
        v0 = arc(hermite(p["sx"], ta))
        s0 = (v0 - arc(hermite(p["sx"], ta - e))) / e
        sz = hermite([[ta, v0, s0]] + p["sz_after"], t)
    sz += fl["bob_m"] * math.sin(phw) * flying
    sz += bo["hero_float_m"] * math.sin(math.pi * ss(t, 1.6, 3.2))
    sz -= fa["drop_k"] * soft_sq(t, fa["drop_start_s"], fa["soft_s"])
    y = hermite(p["depth"], t)
    k = (d + y) / d  # keep the screen position whatever the depth

    # body: flying pose -> hero pose as ONE rotation about a single tilted axis (slerp), like a thrown object turning
    # freely; it starts with the clap and arrives quickly with no long tail, handing over to the hero's slow drift.
    pitch = bo["pitch_fly_deg"] + fl["pitch_wobble_deg"] * math.sin(phw - fl["pitch_lag"]) * flying
    bank = bo["bank_deg"] * (1 - ss(t, *bo["bank_out_s"]))
    q_fly = (_R("z", bo["yaw_start_deg"]) @ _R("y", bank) @ _R("x", pitch) @ BIRD).to_quaternion()
    yaw_up = (bo["turn_to_deg"] + bo["hero_creep_deg"] * ease_out(t, *bo["hero_creep_s"])
              + bo["fall_creep_deg"] * ss(t, *bo["fall_creep_s"]))
    q_up = (_R("z", yaw_up) @ _R("x", 90) @ BIRD).to_quaternion()
    q = q_fly.slerp(q_up, sstep(t, *bo["turn_s"]))
    fall = -fa["roll_k"] * soft_sq(t, fa["roll_start_s"], fa["soft_s"])
    d0, d1 = bo["drop_tilt_s"]
    tilt = bo["drop_tilt_deg"] * math.sin(math.pi * min(1, max(0, (t - d0) / (d1 - d0)))) ** 2
    rot = _R("y", fall + tilt) @ q.to_matrix()
    return (sx * k, y, sz * k), rot.to_quaternion(), max(0.0, wing)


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

    hero_loc, _, _ = pose(cfg, cfg["hero_t"], d)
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
