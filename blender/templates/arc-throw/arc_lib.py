"""Arc-throw template ("Old books, new inbox" opener): the book is thrown along an arc from bottom-left,
hangs and turns at dead centre (hero with glint + twinkle stars), then falls out bottom-right.

Reuses the book model, materials and lighting from templates/book-turntable/book_lib.py.
Motion is baked per frame from Hermite curves in template.json, so timing edits are number edits.
"""
import json
import math
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "book-turntable"))
import book_lib  # noqa: E402


def load_config():
    with open(os.path.join(HERE, "template.json"), encoding="utf-8") as f:
        return json.load(f)


def hermite(keys, t):
    """Cubic Hermite through [time, value, slope] keys; linear extrapolation outside."""
    if t <= keys[0][0]:
        t0, v0, s0 = keys[0]
        return v0 + s0 * (t - t0)
    if t >= keys[-1][0]:
        t1, v1, s1 = keys[-1]
        return v1 + s1 * (t - t1)
    for (t0, v0, s0), (t1, v1, s1) in zip(keys, keys[1:]):
        if t0 <= t <= t1:
            h = t1 - t0
            u = (t - t0) / h
            h00 = 2 * u ** 3 - 3 * u ** 2 + 1
            h10 = u ** 3 - 2 * u ** 2 + u
            h01 = -2 * u ** 3 + 3 * u ** 2
            h11 = u ** 3 - u ** 2
            return h00 * v0 + h10 * h * s0 + h01 * v1 + h11 * h * s1
    return keys[-1][1]


def pose(cfg, t, d):
    """World location + rotation of the book rig at time t (seconds)."""
    a, mo = cfg["arc"], cfg["motion"]
    sx = hermite(mo["sx"], t)
    r = (sx / a["x"]) ** 2
    sz = a["z"] * r
    side = a["depth_left"] if sx < 0 else a["depth_right"]
    y = a["depth_apex"] + (side - a["depth_apex"]) * r
    h0, h1 = mo["hero_window_s"]
    if h0 < t < h1:
        sz += mo["hero_float_m"] * math.sin(math.pi * (t - h0) / (h1 - h0))
    k = (d + y) / d  # keep the screen position whatever the depth
    slope = 2 * -a["z"] * sx / a["x"] ** 2
    bank = a["bank_factor"] * math.atan(slope)
    turn = math.radians(hermite(mo["turn"], t))
    return (sx * k, y, sz * k), (0.0, bank, turn)


def add_glint(cfg):
    g = cfg["glint"]
    mat = bpy.data.materials["MAT_FRONT"]
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    uv = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(uv.outputs["UV"], sep.inputs[0])
    # c = (u + (1 - v)) / 2 runs 0 (top-left) to 1 (bottom-right)
    inv = nt.nodes.new("ShaderNodeMath"); inv.operation = "SUBTRACT"; inv.inputs[0].default_value = 1.0
    nt.links.new(sep.outputs["Y"], inv.inputs[1])
    add = nt.nodes.new("ShaderNodeMath"); add.operation = "ADD"
    nt.links.new(sep.outputs["X"], add.inputs[0]); nt.links.new(inv.outputs[0], add.inputs[1])
    half = nt.nodes.new("ShaderNodeMath"); half.operation = "MULTIPLY"; half.inputs[1].default_value = 0.5
    nt.links.new(add.outputs[0], half.inputs[0])
    sweep = nt.nodes.new("ShaderNodeValue"); sweep.name = sweep.label = "GLINT_SWEEP"
    dist = nt.nodes.new("ShaderNodeMath"); dist.operation = "SUBTRACT"
    nt.links.new(half.outputs[0], dist.inputs[0]); nt.links.new(sweep.outputs[0], dist.inputs[1])
    ab = nt.nodes.new("ShaderNodeMath"); ab.operation = "ABSOLUTE"
    nt.links.new(dist.outputs[0], ab.inputs[0])
    mr = nt.nodes.new("ShaderNodeMapRange"); mr.interpolation_type = "SMOOTHSTEP"
    mr.inputs["From Min"].default_value = 0.0; mr.inputs["From Max"].default_value = g["width"]
    mr.inputs["To Min"].default_value = g["strength"]; mr.inputs["To Max"].default_value = 0.0
    nt.links.new(ab.outputs[0], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], bsdf.inputs["Emission Strength"])
    bsdf.inputs["Emission Color"].default_value = (*g["colour"], 1.0)

    fps = cfg["fps"]
    for t, v in ((0.0, -0.3), (g["start_s"], -0.3), (g["end_s"], 1.3), (cfg["frames"] / fps, 1.3)):
        sweep.outputs[0].default_value = v
        sweep.outputs[0].keyframe_insert("default_value", frame=1 + round(t * fps))


def star_mesh(name, r_out=1.0, r_in=0.13, points=4, rot=0.0):
    verts, faces = [(0, 0, 0)], []
    n = points * 2
    for i in range(n):
        ang = rot + math.pi * 2 * i / n + math.pi / 2
        r = r_out if i % 2 == 0 else r_in
        verts.append((math.cos(ang) * r, 0, math.sin(ang) * r))
    for i in range(n):
        faces.append((0, 1 + i, 1 + (i + 1) % n))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    return me


def add_stars(cfg, hero_loc, book_T):
    s = cfg["stars"]
    fps = cfg["fps"]
    mat = bpy.data.materials.new("MAT_STAR")
    try:
        mat.use_nodes = True
    except Exception:
        pass
    nt = mat.node_tree
    for n in list(nt.nodes):
        if n.type != "OUTPUT_MATERIAL":
            nt.nodes.remove(n)
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*s["colour"], 1.0)
    em.inputs["Strength"].default_value = s["strength"]
    nt.links.new(em.outputs[0], nt.nodes["Material Output"].inputs["Surface"])

    big = star_mesh("STAR_big", 1.0, 0.11, 4)
    small = star_mesh("STAR_small", 0.45, 0.08, 4, rot=math.pi / 4)
    for m in (big, small):
        m.materials.append(mat)
    hx, hy, hz = hero_loc
    for i, (t0, x, z, size) in enumerate(s["items"]):
        for me, tag in ((big, "a"), (small, "b")):
            ob = bpy.data.objects.new(f"STAR_{i}{tag}", me)
            bpy.context.scene.collection.objects.link(ob)
            ob.location = (hx + x, hy - book_T / 2 - 0.03, hz + z)
            keys = ((t0 - 0.01, 0.0, 0), (t0, 0.0, 0), (t0 + 0.15, size, 25), (t0 + s["life_s"], 0.0, 70))
            for t, sc, rot in keys:
                f = 1 + t * fps
                ob.scale = (sc, sc, sc) if sc > 0 else (1e-4, 1e-4, 1e-4)
                ob.rotation_euler = (0, math.radians(rot), 0)
                ob.keyframe_insert("scale", frame=f)
                ob.keyframe_insert("rotation_euler", frame=f)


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
    scene.name = "ArcThrow"
    target = bpy.data.objects.new("TARGET", None)
    scene.collection.objects.link(target)
    rig = bpy.data.objects.new("BOOK_RIG", None)
    scene.collection.objects.link(rig)
    book = book_lib.read_book(book_dir, bcfg)
    book_lib.build_book(book, bcfg, rig)

    lt = bcfg.get("lights", {})
    # lights follow the hero position (centre, slightly forward)
    book_lib.add_area("LIGHT_key", (-0.9, -1.4, 0.7), 0.8, lt.get("key_w", 40), target)
    book_lib.add_area("LIGHT_fill", (1.1, -1.2, 0.1), 1.0, lt.get("fill_w", 14), target)
    book_lib.add_area("LIGHT_rim", (0.6, 0.8, 0.8), 0.5, lt.get("rim_w", 70), target)
    book_lib.add_area("LIGHT_top", (0.0, -0.2, 1.2), 0.6, lt.get("top_w", 14), target)
    book_lib.setup_world(scene)
    book_lib.setup_camera(scene, bcfg, "9x16", target)
    book_lib.setup_render(scene, bcfg, "eevee")
    target.location = (0, cfg["arc"]["depth_apex"], 0)  # focus + light aim at the hero spot
    scene.camera.location = (0, -cc["frame_height_m"] * cc["lens_mm"] / cc["sensor_height_mm"], 0)
    scene.camera.constraints.clear()
    scene.camera.rotation_euler = (math.radians(90), 0, 0)
    scene.camera.data.dof.focus_object = rig

    d = -scene.camera.location[1]
    fps = cfg["fps"]
    for f in range(0, cfg["frames"] + 3):  # one extra each side so motion blur has data
        loc, rot = pose(cfg, (f - 1) / fps, d)
        rig.location, rig.rotation_euler = loc, rot
        rig.keyframe_insert("location", frame=f)
        rig.keyframe_insert("rotation_euler", frame=f)

    hero_t = sum(cfg["motion"]["hero_window_s"]) / 2
    hero_loc, _ = pose(cfg, hero_t, d)
    add_glint(cfg)
    add_stars(cfg, hero_loc, book["T"])
    return book
