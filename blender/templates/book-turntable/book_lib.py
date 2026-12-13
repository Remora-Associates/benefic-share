"""Book turntable template: builds the whole scene from code.

Used by render_book.py (per-book renders) and build_template.py (the editable template .blend).
Book axes: width X, thickness Y (front cover at -Y, facing the camera), height Z, centred on the origin.
Spine is on the -X side (left when looking at the front cover).
"""
import json
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
BLENDER_ROOT = os.path.dirname(bpy.app.binary_path)


def load_config():
    with open(os.path.join(HERE, "template.json"), encoding="utf-8") as f:
        return json.load(f)


# ---------------------------------------------------------------- images / book info

def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def load_image(path):
    if not path or not os.path.isfile(path):
        return None
    img = bpy.data.images.load(path, check_existing=True)
    img.colorspace_settings.name = "sRGB"
    return img


def edge_colour(img, side="left", frac=0.03):
    """Average colour of a thin strip of the image (sRGB 0-1), sampled from a small copy."""
    w, h = img.size
    small = img.copy()
    sw = 200
    small.scale(sw, max(1, int(sw * h / w)))
    sw, sh = small.size
    arr = np.empty(sw * sh * 4, dtype=np.float32)
    small.pixels.foreach_get(arr)
    arr = arr.reshape(sh, sw, 4)
    n = max(1, int(sw * frac))
    strip = arr[:, :n, :3] if side == "left" else arr[:, -n:, :3]
    bpy.data.images.remove(small)
    return [float(v) for v in strip.reshape(-1, 3).mean(axis=0)]


def read_book(book_dir, cfg):
    """Return dict with images, real dimensions (m) and colours for one book folder."""
    info = {}
    if book_dir and os.path.isfile(os.path.join(book_dir, "book.json")):
        with open(os.path.join(book_dir, "book.json"), encoding="utf-8") as f:
            info = json.load(f)

    def find(stem):
        if not book_dir:
            return None
        for ext in (".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff"):
            p = os.path.join(book_dir, stem + ext)
            if os.path.isfile(p):
                return p
        return None

    front = load_image(find("front"))
    spine = load_image(find("spine"))
    back = load_image(find("back"))

    H = cfg["book"]["height_m"]
    if front:
        fw, fh = front.size
        W = H * fw / fh
    else:
        W = H * 0.66
    if spine:
        sw, sh = spine.size
        T = H * sw / sh
    elif "thickness_mm" in info:
        T = info["thickness_mm"] / 1000.0
    else:
        T = cfg["book"]["default_thickness_m"]
    T = max(T, 0.008)

    edge = info.get("edge_colour") or (edge_colour(front, "left") if front else [0.25, 0.25, 0.28])
    return {
        "front": front, "spine": spine, "back": back,
        "W": W, "H": H, "T": T,
        "edge": edge,
        "spine_title": info.get("spine_title", ""),
        "spine_text_colour": info.get("spine_text_colour"),
    }


# ---------------------------------------------------------------- materials

def _bsdf(mat):
    try:
        mat.use_nodes = True
    except Exception:
        pass
    return mat.node_tree.nodes.get("Principled BSDF")


def _set(bsdf, name, value):
    if name in bsdf.inputs:
        bsdf.inputs[name].default_value = value


def cover_material(name, img, edge_lin, cfg, tex_name):
    mat = bpy.data.materials.new(name)
    bsdf = _bsdf(mat)
    _set(bsdf, "Roughness", cfg["materials"]["cover_roughness"])
    _set(bsdf, "Coat Weight", cfg["materials"]["cover_coat"])
    _set(bsdf, "Coat Roughness", 0.3)
    _set(bsdf, "Base Color", (*edge_lin, 1.0))
    if img is not None:
        tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
        tex.name = tex.label = tex_name
        tex.image = img
        tex.extension = "EXTEND"
        tex.interpolation = "Cubic"
        tex.location = (-400, 200)
        mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def pages_material(cfg):
    mat = bpy.data.materials.new("MAT_PAGES")
    bsdf = _bsdf(mat)
    nt = mat.node_tree
    _set(bsdf, "Roughness", 0.85)
    coord = nt.nodes.new("ShaderNodeTexCoord")
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = "Y"
    wave.inputs["Scale"].default_value = 2200.0
    wave.inputs["Distortion"].default_value = 1.5
    wave.inputs["Detail"].default_value = 1.0
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    base = cfg["materials"]["page_color"]
    ramp.color_ramp.elements[0].color = (*[srgb_to_linear(c * 0.82) for c in base], 1)
    ramp.color_ramp.elements[1].color = (*[srgb_to_linear(c) for c in base], 1)
    ramp.color_ramp.elements[0].position = 0.35
    nt.links.new(coord.outputs["Object"], wave.inputs["Vector"])
    nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def flat_material(name, rgb_lin, rough=0.5):
    mat = bpy.data.materials.new(name)
    bsdf = _bsdf(mat)
    _set(bsdf, "Base Color", (*rgb_lin, 1.0))
    _set(bsdf, "Roughness", rough)
    return mat


# ---------------------------------------------------------------- geometry

def box(name, mn, mx, side_mats, mats, uv_fns=None, bevel=0.0008, segments=3):
    """Axis-aligned box. side_mats maps '-x','+x','-y','+y','-z','+z' -> material index (default 0).
    uv_fns maps side -> f(co) -> (u, v)."""
    uv_fns = uv_fns or {}
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    x0, y0, z0 = mn
    x1, y1, z1 = mx
    v = [bm.verts.new(c) for c in [
        (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
        (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]]
    faces = {
        "-z": (v[0], v[3], v[2], v[1]),
        "+z": (v[4], v[5], v[6], v[7]),
        "-y": (v[0], v[1], v[5], v[4]),
        "+y": (v[2], v[3], v[7], v[6]),
        "-x": (v[3], v[0], v[4], v[7]),
        "+x": (v[1], v[2], v[6], v[5]),
    }
    uv = bm.loops.layers.uv.new("UVMap")
    for side, vs in faces.items():
        f = bm.faces.new(vs)
        f.material_index = side_mats.get(side, 0)
        fn = uv_fns.get(side)
        for loop in f.loops:
            co = loop.vert.co
            loop[uv].uv = fn(co) if fn else (co.x * 4, co.z * 4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    for p in me.polygons:
        p.use_smooth = True
    try:
        me.set_sharp_from_angle(angle=math.radians(35))
    except Exception:
        pass
    if bevel > 0:
        b = obj.modifiers.new("Bevel", "BEVEL")
        b.width = bevel
        b.segments = segments
        b.limit_method = "ANGLE"
    return obj


def build_book(book, cfg, rig):
    W, H, T = book["W"], book["H"], book["T"]
    b = cfg["book"]["board_m"]
    o = cfg["book"]["overhang_m"]
    edge_lin = [srgb_to_linear(c) for c in book["edge"]]

    m_edge = flat_material("MAT_EDGE", edge_lin, cfg["materials"]["cover_roughness"])
    m_front = cover_material("MAT_FRONT", book["front"], edge_lin, cfg, "TEX_FRONT")
    m_back = cover_material("MAT_BACK", book["back"], edge_lin, cfg, "TEX_BACK")
    m_spine = cover_material("MAT_SPINE", book["spine"], edge_lin, cfg, "TEX_SPINE")
    m_pages = pages_material(cfg)
    mats = [m_edge, m_front, m_back, m_spine, m_pages]

    xh, zh, yh = W / 2, H / 2, T / 2
    eps = 0.0003
    u_front = lambda co: ((co.x + xh) / W, (co.z + zh) / H)
    u_back = lambda co: ((xh - co.x) / W, (co.z + zh) / H)
    u_spine = lambda co: ((yh - co.y) / T, (co.z + zh) / H)

    parts = [
        box("BOOK_front_board", (-xh, -yh, -zh), (xh, -yh + b, zh), {"-y": 1}, mats, {"-y": u_front}),
        box("BOOK_back_board", (-xh, yh - b, -zh), (xh, yh, zh), {"+y": 2}, mats, {"+y": u_back}),
        # spine pokes out by eps on -X and is inset by eps elsewhere, so no faces are coplanar (no z-fighting)
        box("BOOK_spine", (-xh - eps, -yh + eps, -zh + eps), (-xh + b, yh - eps, zh - eps), {"-x": 3}, mats,
            {"-x": u_spine}, bevel=min(0.002, T * 0.08), segments=4),
        box("BOOK_pages", (-xh + b * 0.5, -yh + b + eps, -zh + o), (xh - o, yh - b - eps, zh - o),
            {s: 4 for s in ("+x", "-z", "+z", "-y", "+y", "-x")}, mats, bevel=0.0004, segments=2),
    ]
    for p in parts:
        p.parent = rig

    title = book.get("spine_title")
    if title and book["spine"] is None:
        cu = bpy.data.curves.new("SPINE_TITLE", "FONT")
        cu.body = title
        cu.align_x = "CENTER"
        cu.align_y = "CENTER"
        font_path = "C:/Windows/Fonts/georgiab.ttf"
        if os.path.isfile(font_path):
            cu.font = bpy.data.fonts.load(font_path, check_existing=True)
        cu.size = min(T * 0.5, 0.8 * H / (0.62 * max(1, len(title))))
        txt = bpy.data.objects.new("SPINE_TITLE", cu)
        bpy.context.scene.collection.objects.link(txt)
        lum = 0.299 * book["edge"][0] + 0.587 * book["edge"][1] + 0.114 * book["edge"][2]
        col = book.get("spine_text_colour") or ([0.95, 0.93, 0.88] if lum < 0.5 else [0.08, 0.08, 0.08])
        cu.materials.append(flat_material("MAT_SPINE_TEXT", [srgb_to_linear(c) for c in col], 0.4))
        rot = Matrix(((0, 0, -1), (0, -1, 0), (-1, 0, 0))).to_4x4()
        txt.matrix_world = Matrix.Translation((-xh - eps - 0.0004, 0, 0)) @ rot
        txt.parent = rig
    return parts


# ---------------------------------------------------------------- scene

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def animate_rig(rig, cfg):
    mo = cfg["motion"]
    for f, val in mo["rotation_z"]:
        rig.rotation_euler[2] = math.radians(val)
        rig.keyframe_insert("rotation_euler", index=2, frame=f)
    for f, val in mo["rotation_y_lean"]:
        rig.rotation_euler[1] = math.radians(val)
        rig.keyframe_insert("rotation_euler", index=1, frame=f)
    for f, val in mo["location_y_in"]:
        rig.location[1] = val
        rig.keyframe_insert("location", index=1, frame=f)
    for f, val in mo["location_z"]:
        rig.location[2] = val
        rig.keyframe_insert("location", index=2, frame=f)


def add_area(name, loc, size, energy, target):
    ld = bpy.data.lights.new(name, "AREA")
    ld.size = size
    ld.energy = energy
    ob = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    c = ob.constraints.new("TRACK_TO")
    c.target = target
    c.track_axis = "TRACK_NEGATIVE_Z"
    c.up_axis = "UP_Y"
    return ob


def setup_world(scene):
    world = bpy.data.worlds.new("WORLD")
    scene.world = world
    try:
        world.use_nodes = True
    except Exception:
        pass
    nt = world.node_tree
    bg = nt.nodes.get("Background")
    hdri = os.path.join(BLENDER_ROOT, "5.3", "datafiles", "studiolights", "world", "studio.exr")
    if not os.path.isfile(hdri):
        import glob
        hits = glob.glob(os.path.join(BLENDER_ROOT, "*", "datafiles", "studiolights", "world", "studio.exr"))
        hdri = hits[0] if hits else None
    if hdri and bg:
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(hdri, check_existing=True)
        nt.links.new(env.outputs["Color"], bg.inputs["Color"])
        bg.inputs["Strength"].default_value = 0.25


def setup_camera(scene, cfg, aspect, target):
    cc = cfg["camera"]
    cam_d = bpy.data.cameras.get("CAM") or bpy.data.cameras.new("CAM")
    cam = bpy.data.objects.get("CAMERA")
    if cam is None:
        cam = bpy.data.objects.new("CAMERA", cam_d)
        scene.collection.objects.link(cam)
        c = cam.constraints.new("TRACK_TO")
        c.target = target
        c.track_axis = "TRACK_NEGATIVE_Z"
        c.up_axis = "UP_Y"
    cam_d.lens = cc["lens_mm"]
    cam_d.sensor_fit = "VERTICAL"
    cam_d.sensor_height = cc["sensor_height_mm"]
    fh = cc["frame_height_m"][aspect]
    d = fh * cc["lens_mm"] / cc["sensor_height_mm"]
    e = math.radians(cc["elevation_deg"])
    cam.location = (0, -d * math.cos(e), d * math.sin(e))
    cam_d.dof.use_dof = True
    cam_d.dof.focus_object = target
    cam_d.dof.aperture_fstop = cc["fstop"]
    scene.camera = cam
    w, h = cfg["aspects"][aspect]
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    return cam


def engine_id(kind):
    items = [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    if kind == "cycles":
        return "CYCLES"
    for cand in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        if cand in items:
            return cand
    return items[0]


def setup_render(scene, cfg, engine="eevee"):
    r = cfg["render"]
    scene.render.engine = engine_id(engine)
    scene.render.fps = cfg["fps"]
    scene.frame_start = 1
    scene.frame_end = cfg["frames"]
    scene.render.film_transparent = True
    scene.render.use_motion_blur = True
    scene.render.motion_blur_shutter = r["motion_blur_shutter"]
    if engine == "cycles":
        scene.cycles.samples = r["cycles_samples"]
        scene.cycles.use_denoising = True
        try:
            prefs = bpy.context.preferences.addons["cycles"].preferences
            for dev_type in ("OPTIX", "CUDA"):
                try:
                    prefs.compute_device_type = dev_type
                    prefs.get_devices()
                    gpus = [d for d in prefs.devices if d.type == dev_type]
                    if gpus:
                        for d in prefs.devices:
                            d.use = d.type == dev_type
                        scene.cycles.device = "GPU"
                        break
                except Exception:
                    continue
        except Exception as ex:
            print("GPU setup failed, using CPU:", ex)
    else:
        scene.eevee.taa_render_samples = r["eevee_samples"]
        for attr in ("use_raytracing", "use_shadows"):
            if hasattr(scene.eevee, attr):
                setattr(scene.eevee, attr, True)
    for vt in r["view_transform_preference"]:
        try:
            scene.view_settings.view_transform = vt
            break
        except Exception:
            continue
    im = scene.render.image_settings
    try:
        im.media_type = "IMAGE"
    except Exception:
        pass
    im.file_format = "PNG"
    im.color_mode = "RGBA"
    im.color_depth = "8"
    im.compression = 15


def build_scene(book_dir, cfg, aspect="16x9", engine="eevee"):
    reset()
    scene = bpy.context.scene
    scene.name = "BookTurntable"

    target = bpy.data.objects.new("TARGET", None)
    scene.collection.objects.link(target)

    rig = bpy.data.objects.new("BOOK_RIG", None)
    rig.empty_display_type = "ARROWS"
    rig.empty_display_size = 0.1
    scene.collection.objects.link(rig)

    book = read_book(book_dir, cfg)
    build_book(book, cfg, rig)
    animate_rig(rig, cfg)

    lt = cfg.get("lights", {})
    add_area("LIGHT_key", (-0.9, -1.1, 0.7), 0.8, lt.get("key_w", 40), target)
    add_area("LIGHT_fill", (1.1, -0.9, 0.1), 1.0, lt.get("fill_w", 14), target)
    add_area("LIGHT_rim", (0.6, 1.0, 0.8), 0.5, lt.get("rim_w", 70), target)
    add_area("LIGHT_top", (0.0, 0.1, 1.2), 0.6, lt.get("top_w", 14), target)
    setup_world(scene)
    setup_camera(scene, cfg, aspect, target)
    setup_render(scene, cfg, engine)
    scene.frame_set(cfg["motion"]["hero_frame"])
    return book
