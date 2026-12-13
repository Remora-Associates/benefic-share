"""Blender side: turn doodle_art frames into a Grease Pencil object (one keyframe per frame), ortho camera,
EEVEE with transparent film. Built from code every time; the .blend is only a generated copy."""
import json
import os

import bpy
import numpy as np

import doodle_art as da

HERE = os.path.dirname(os.path.abspath(__file__))


def load_config():
    with open(os.path.join(HERE, "template.json"), encoding="utf-8") as fh:
        return json.load(fh)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def ink_material(cfg):
    m = bpy.data.materials.new("ink")
    bpy.data.materials.create_gpencil_data(m)
    g = m.grease_pencil
    g.show_stroke, g.show_fill = True, False
    g.color = (*cfg["ink"], 1.0)
    # Blender 5 shades GP materials through their node tree (default BSDF renders black with no lights):
    # make it a flat emission of the ink colour so the line is exactly the ink colour, unlit.
    if getattr(m, "node_tree", None) is not None:
        nt = m.node_tree
        nt.nodes.clear()
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (*cfg["ink"], 1.0)
        em.inputs["Strength"].default_value = 1.0
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m


def framing(clip, cfg, aspect):
    lo, hi = da.bbox_all(clip, cfg)
    ctr = (lo + hi) / 2
    w, h = hi - lo
    W, H = cfg["aspects"][aspect]
    if W >= H:  # ortho_scale spans the width
        scale = max(w / cfg["fill_16x9"], h / 0.8 * W / H)
    else:  # ortho_scale spans the height
        scale = max(w / cfg["fill_9x16"] * H / W, h / 0.7)
    return ctr, scale


def build_scene(clip, cfg, aspect, frames=None):
    reset()
    sc = bpy.context.scene
    sc.render.fps = cfg["fps"]
    sc.frame_start, sc.frame_end = 1, cfg["frames"]
    W, H = cfg["aspects"][aspect]
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        try:
            sc.render.engine = eng
            break
        except TypeError:
            continue
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.view_settings.view_transform = "Standard"
    sc.grease_pencil_settings.antialias_threshold = 1.0

    ctr, scale = framing(clip, cfg, aspect)
    gp = bpy.data.grease_pencils.new(clip.name)
    gp.materials.append(ink_material(cfg))
    ob = bpy.data.objects.new(clip.name, gp)
    sc.collection.objects.link(ob)
    layer = gp.layers.new("ink")
    layer.use_lights = False  # unlit: ink stays its exact colour
    for f in (frames or range(1, cfg["frames"] + 1)):
        strokes = da.frame_strokes(clip, f, cfg)
        d = layer.frames.new(f).drawing
        strokes = [s for s in strokes if len(s[0]) >= 2]
        if not strokes:
            continue
        d.add_strokes([len(s[0]) for s in strokes])
        P = np.vstack([s[0] for s in strokes]) - ctr
        pos = np.zeros((len(P), 3), np.float32)
        pos[:, 0], pos[:, 2] = P[:, 0], P[:, 1]
        rad = np.concatenate([np.resize(s[1], len(s[0])) for s in strokes]).astype(np.float32)
        op = np.concatenate([np.full(len(s[0]), s[2]) for s in strokes]).astype(np.float32)
        d.attributes["position"].data.foreach_set("vector", pos.ravel())
        for name, arr in (("radius", rad), ("opacity", op)):
            if name not in d.attributes:
                d.attributes.new(name, "FLOAT", "POINT")
            d.attributes[name].data.foreach_set("value", arr)
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = scale
    cam = bpy.data.objects.new("cam", cam_data)
    cam.location = (0, -10, 0)
    cam.rotation_euler = (np.pi / 2, 0, 0)
    sc.collection.objects.link(cam)
    sc.camera = cam
    return ob
