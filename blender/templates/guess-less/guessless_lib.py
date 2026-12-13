"""Guess Less opener: a rotary card file spins in, stops, one campaign card lifts out to camera, '?' -> title, exits.

Scene built from code; card text, colours, fonts and timings come from template.json (merged with per-export overrides).
Ported 1:1 from storyboards/guess-less/stills.py --anim (rendered 2026-12-03).
"""
import copy
import json
import math
import os

import bmesh
import bpy
from bpy_extras.anim_utils import action_get_channelbag_for_slot
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))


# ---------------------------------------------------------------- config
def deep_merge(base, over):
    out = copy.deepcopy(base)
    for k, v in over.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def set_path(cfg, dotted, raw):
    try:
        val = json.loads(raw)
    except ValueError:
        val = raw
    keys = dotted.split(".")
    d = cfg
    for k in keys[:-1]:
        d = d.setdefault(k, {})
    d[keys[-1]] = val


def load_config(params_file=None, sets=()):
    with open(os.path.join(HERE, "template.json"), encoding="utf-8") as f:
        cfg = json.load(f)
    if params_file:
        with open(params_file, encoding="utf-8") as f:
            cfg = deep_merge(cfg, json.load(f))
    for s in sets:
        k, _, v = s.partition("=")
        set_path(cfg, k.strip(), v)
    return cfg


def resolve_font(path):
    for c in (path, os.path.join(HERE, path), os.path.join(r"C:\Windows\Fonts", path)):
        if os.path.isfile(c):
            return c
    raise SystemExit(f"[gl] font not found: {path}")


def srgb(c):
    return tuple(x ** 2.2 for x in c[:3]) + (1,)


def ease_out3(u):
    return 1 - (1 - u) ** 3


def smooth(u):
    u = min(max(u, 0.0), 1.0)
    return u * u * (3 - 2 * u)


def span(f, a, b):
    return min(max((f - a) / (b - a), 0.0), 1.0)


# ---------------------------------------------------------------- scene + animation
def build_scene(cfg):
    mode = cfg["face_to_title"]["mode"]
    if mode != "cut":
        raise SystemExit(f"[gl] face_to_title.mode '{mode}' not built yet (only 'cut'; the wipe is a TODO)")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    col = scene.collection
    n_frames = int(cfg["frames"])
    kb = (cfg["base_frames"] - 1) / (n_frames - 1)
    W, CD, FN, TS, CO, TM, CA = (cfg["wheel"], cfg["card"], cfg["fonts"], cfg["text_sizes"], cfg["colours"],
                                cfg["timing"], cfg["camera"])
    CW, CH, CT, R0, NCARD, K = W["card_w"], W["card_h"], W["card_t"], W["inner_r"], int(W["cards"]), int(W["hero_slot"])
    cats = {k: v for k, v in cfg["categories"].items() if k != "comment"}
    if CD["tab_colour"]:
        hero_col = CD["tab_colour"]
    elif CD["category"] in cats:
        hero_col = cats[CD["category"]]
    else:
        raise SystemExit(f"[gl] unknown category '{CD['category']}' (set card.tab_colour or use one of {list(cats)})")
    cat_label = CD["category_label"] or CD["category"].upper()
    fonts = {k: resolve_font(v) for k, v in FN.items() if k != "comment"}

    def material(name, color, rough=0.6, metal=0.0):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = srgb(color)
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = metal
        return m

    M_CARD = material("MAT_CARD", CO["card"], 0.75)
    M_INK = material("MAT_INK", CO["ink"], 0.5)
    M_INK_SOFT = material("MAT_INK_SOFT", CO["ink_soft"], 0.6)
    M_RULE = material("MAT_RULE", CO["rule"], 0.6)
    M_METAL = material("MAT_METAL", CO["metal"], 0.35, 1.0)
    M_BASE = material("MAT_BASE", CO["base"], 0.45)
    M_TAB = {k: material("MAT_TAB_" + k, c, 0.55) for k, c in cats.items()}
    M_HERO_TAB = material("MAT_TAB_HERO", hero_col, 0.55)

    def box(name, size, loc=(0, 0, 0), mat=None, parent=None):
        me = bpy.data.meshes.new(name)
        sx, sy, sz = (s / 2 for s in size)
        v = [(x, y, z) for x in (-sx, sx) for y in (-sy, sy) for z in (-sz, sz)]
        f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        me.from_pydata(v, [], f)
        ob = bpy.data.objects.new(name, me)
        col.objects.link(ob)
        ob.location = loc
        if mat:
            me.materials.append(mat)
        if parent:
            ob.parent = parent
        return ob

    def text(name, body, font, size, loc, mat, parent, align="LEFT", width=None):
        cu = bpy.data.curves.new(name, "FONT")
        cu.body = body
        cu.font = bpy.data.fonts.load(font, check_existing=True)
        cu.size = size
        cu.align_x = align
        cu.align_y = "TOP"
        if width:
            cu.text_boxes[0].width = width
            cu.text_boxes[0].x = -width / 2 if align == "CENTER" else 0
        ob = bpy.data.objects.new(name, cu)
        col.objects.link(ob)
        ob.parent = parent
        ob.location = loc
        cu.materials.append(mat)
        return ob

    def make_card(name, tab_mat, tab_x, hero=False):
        """Card in local XY (x along axle, y radial up from bottom edge), face toward +Z. Origin = bottom-centre edge."""
        c = box(name, (CW, CH, CT), (0, 0, 0), M_CARD)
        c.data.transform(Matrix.Translation((0, CH / 2, 0)))
        box(name + "_TAB", (0.022, 0.009, CT), (tab_x, CH + 0.0045, 0), tab_mat, c)
        box(name + "_RULE", (CW * 0.9, 0.0005, 0.0002), (0, CH - 0.013, CT / 2 + 0.0001), M_RULE, c)
        z = CT / 2 + 0.0002
        if hero:
            text(name + "_CAT", cat_label, fonts["label"], TS["category"], (-CW / 2 + 0.007, CH - 0.004, z),
                 material("MAT_CATINK", hero_col, 0.5), c)
            text(name + "_NUM", CD["num"], fonts["number"], TS["number"], (CW / 2 - 0.007, CH - 0.0035, z), M_INK_SOFT, c,
                 align="RIGHT")
            text(name + "_TITLE", CD["title"], fonts["title"], TS["title"], (0, CH - 0.019, z), M_INK, c, align="CENTER",
                 width=CW * 0.86)
            text(name + "_SERIES", CD["series"], fonts["label"], TS["series"], (0, 0.010, z), M_INK_SOFT, c, align="CENTER")
        else:
            text(name + "_Q", CD["face"], fonts["face"], TS["face_wheel"], (0, CH - 0.012, z), M_INK, c, align="CENTER")
        return c

    # ------------------------------------------------ the file
    RIG = bpy.data.objects.new("FILE_RIG", None)
    col.objects.link(RIG)
    WHEEL = bpy.data.objects.new("WHEEL", None)
    col.objects.link(WHEEL)
    WHEEL.parent = RIG
    cat_list = list(cats)
    cards = []
    for i in range(NCARD):
        tab_x = (-0.032, -0.008, 0.016, 0.034)[i % 4]
        c = make_card(f"CARD_{i:02d}", M_TAB[cat_list[(i * 3) % len(cat_list)]], tab_x)
        c.parent = WHEEL
        a = 2 * math.pi * i / NCARD
        c.matrix_parent_inverse = Matrix.Identity(4)
        c.matrix_basis = Matrix.Rotation(a, 4, "X") @ Matrix.Rotation(math.radians(90), 4, "X") @ Matrix.Translation((0, R0, 0))
        cards.append(c)
    for sx in (-1, 1):
        me = bpy.data.meshes.new("DISC")
        d = bpy.data.objects.new("DISC", me)
        col.objects.link(d)
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=48, radius1=R0 * 0.95, radius2=R0 * 0.95, depth=0.004)
        bm.to_mesh(me)
        me.materials.append(M_METAL)
        d.rotation_euler = (0, math.radians(90), 0)
        d.location = (sx * (CW / 2 + 0.004), 0, 0)
        d.parent = WHEEL
    box("AXLE", (CW + 0.05, 0.006, 0.006), (0, 0, 0), M_METAL, RIG)
    for sx in (-1, 1):
        box("ARM", (0.006, 0.010, 0.085), (sx * (CW / 2 + 0.022), 0, -0.042), M_METAL, RIG)
    box("FOOT", (CW + 0.07, 0.11, 0.010), (0, 0, -0.088), M_BASE, RIG)
    HERO = make_card("HERO", M_HERO_TAB, 0.016, hero=True)

    # ------------------------------------------------ camera + lights
    camd = bpy.data.cameras.new("CAM")
    camd.lens = CA["lens_mm"]
    camd.sensor_fit = "VERTICAL"
    camd.sensor_height = CA["sensor_mm"]
    camd.dof.use_dof = True
    camd.dof.aperture_fstop = CA["fstop"]
    cam = bpy.data.objects.new("CAM", camd)
    col.objects.link(cam)
    scene.camera = cam
    TARGET = Vector((0, 0, 0.045))
    ELEV, AZ = math.radians(CA["elev_deg"]), math.radians(CA["az_deg"])

    def place_cam(dist):
        cam.location = TARGET + Vector((math.sin(AZ) * math.cos(ELEV), -math.cos(AZ) * math.cos(ELEV), math.sin(ELEV))) * dist
        cam.rotation_euler = (TARGET - cam.location).to_track_quat("-Z", "Y").to_euler()
        bpy.context.view_layer.update()

    def area(name, loc, power, size, color):
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy, ld.size, ld.color = power, size, color
        lo = bpy.data.objects.new(name, ld)
        col.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = lo.location.to_track_quat("Z", "Y").to_euler()

    area("KEY", (-0.6, -0.6, 0.9), 60, 0.6, (1.0, 0.93, 0.84))
    area("FILL", (0.8, -0.7, 0.2), 12, 0.8, (0.85, 0.9, 1.0))
    area("RIM", (0.3, 0.7, 0.5), 45, 0.4, (0.9, 0.95, 1.0))
    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = tuple(CO["world"][:3]) + (1,)  # linear, as in the storyboard

    R = cfg["render"]
    scene.render.engine = R["engine"]
    scene.eevee.taa_render_samples = int(R["samples"])
    scene.render.film_transparent = True
    scene.render.resolution_x, scene.render.resolution_y = cfg["aspect"]
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "AgX"
    scene.render.use_motion_blur = True
    scene.render.motion_blur_shutter = R["motion_blur_shutter"]
    scene.frame_start, scene.frame_end = 1, n_frames
    scene.render.fps = int(cfg["fps"])
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"

    # ------------------------------------------------ animation (base-timeline maths, keyed on output frames)
    def out_frame(fb):
        return int(round(1 + (fb - 1) / kb))

    def hero_front_matrix(dist, dz=0.0, tilt_back_deg=0.0):
        bpy.context.view_layer.update()
        m = cam.matrix_world @ Matrix.Translation((0, dz - CH / 2, -dist))
        return m @ Matrix.Rotation(math.radians(-tilt_back_deg), 4, "X")

    def lerp_matrix(a, b, t, lift=0.0):
        la, ra, _ = a.decompose()
        lb, rb, _ = b.decompose()
        loc = la.lerp(lb, t) + Vector((0, 0, lift * math.sin(math.pi * t)))
        return Matrix.LocRotScale(loc, ra.slerp(rb, t), None)

    def set_vis(objs, frame, hidden):
        for o in objs:
            o.hide_render = hidden
            o.keyframe_insert("hide_render", frame=frame)

    F_STOP = TM["stop"]
    F_LIFT0, F_LIFT1 = TM["lift"]
    F_EXIT0, F_EXIT1 = TM["hero_exit"]
    SPIN_T = math.radians(W["spin_deg"])
    END_A = -2 * math.pi * K / NCARD
    RIG.rotation_mode = "XYZ"
    HERO.rotation_mode = "QUATERNION"
    hero_all = [HERO] + list(HERO.children)
    q = text("HERO_Q", CD["face"], fonts["face"], TS["face_hero"], (0, CH - 0.017, CT / 2 + 0.0002), M_INK, HERO, align="CENTER")
    hero_text = [o for o in HERO.children if o.type == "FONT" and o is not q]
    slot_all = [cards[K]] + list(cards[K].children)
    fo_stop, fo_swap = out_frame(F_STOP), out_frame(TM["face_to_title"])
    set_vis(hero_all + [q], 1, True)
    set_vis(slot_all, 1, False)
    set_vis(slot_all, fo_stop, True)
    set_vis(hero_all + [q], fo_stop, False)
    set_vis(hero_text, fo_stop, True)
    set_vis([q], fo_swap, True)  # TODO(face_to_title.mode): hard cut, no wipe/glint yet
    set_vis(hero_text, fo_swap, False)
    set_vis(hero_all, out_frame(F_EXIT1) + 1, True)

    M_SLOT = None
    prev_q = None
    for f in range(1, n_frames + 1):
        fb = 1 + (f - 1) * kb
        scene.frame_set(f)
        a = ease_out3(span(fb, *TM["arrive"]))
        s = smooth(span(fb, *TM["sink"]))
        x = span(fb, *TM["file_drop"]) ** 2.4
        RIG.location = (-0.07 * (1 - a), 0.03 * s + 0.03 * x, -0.10 * (1 - a) - 0.05 * s - 0.30 * x)
        RIG.rotation_euler = (0, 0, math.radians(-25) * (1 - a))
        RIG.keyframe_insert("location", frame=f)
        RIG.keyframe_insert("rotation_euler", frame=f)
        u = span(fb, 1, F_STOP)
        WHEEL.rotation_euler = (END_A - SPIN_T * (1 - u) ** 3, 0, 0)
        WHEEL.keyframe_insert("rotation_euler", index=0, frame=f)
        dist = CA["far"] + (CA["near"] - CA["far"]) * smooth(span(fb, *TM["cam_push"])) \
            - CA["end_push"] * smooth(span(fb, TM["cam_push"][1], cfg["base_frames"]))
        place_cam(dist)
        cam.keyframe_insert("location", frame=f)
        cam.keyframe_insert("rotation_euler", frame=f)
        bpy.context.view_layer.update()
        if M_SLOT is None and f >= fo_stop:
            M_SLOT = cards[K].matrix_world.copy()
        if f < fo_stop:
            m = None
        elif fb <= F_LIFT0:
            m = M_SLOT
        elif fb <= F_LIFT1:
            t = ease_out3(smooth(span(fb, F_LIFT0, F_LIFT1)))
            m = lerp_matrix(M_SLOT, hero_front_matrix(CA["hero_dist"]), t, lift=0.05)
        else:
            e = span(fb, F_EXIT0, F_EXIT1) ** 2.6
            m = hero_front_matrix(CA["hero_dist"], dz=-0.24 * e, tilt_back_deg=35 * e)
        if m is not None:
            loc, rot, _ = m.decompose()
            if prev_q is not None and prev_q.dot(rot) < 0:
                rot.negate()
            prev_q = rot
            HERO.location = loc
            HERO.rotation_quaternion = rot
            HERO.keyframe_insert("location", frame=f)
            HERO.keyframe_insert("rotation_quaternion", frame=f)
        bpy.context.view_layer.update()
        tgt = HERO.matrix_world.translation if f >= fo_stop else RIG.matrix_world @ Vector((0, 0, 0.045))
        camd.dof.focus_object = None
        camd.dof.focus_distance = (tgt - cam.matrix_world.translation).length
        camd.dof.keyframe_insert("focus_distance", frame=f)
        camd.dof.aperture_fstop = CA["fstop"] - (CA["fstop"] - CA["fstop_open"]) * smooth(span(fb, *TM["defocus"]))
        camd.dof.keyframe_insert("aperture_fstop", frame=f)
    for idb in (RIG, WHEEL, cam, HERO, camd):
        ad = idb.animation_data
        if ad and ad.action:
            for fc in action_get_channelbag_for_slot(ad.action, ad.action_slot).fcurves:
                if fc.data_path != "hide_render":
                    for kp in fc.keyframe_points:
                        kp.interpolation = "LINEAR"  # keys are on every frame; the eases are in the maths above
    return scene
