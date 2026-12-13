"""Storyboard stills for 'Guess Less' (9x16): a rotary card file spins, stops, one campaign card is pulled out to camera.

Run: Z:\\BLENDER\\blender.exe -b --factory-startup -P stills.py [-- --pct 50]
Poses only (one render per beat), EEVEE. Sample card: Refer a Friend, Other evergreen, No. 01.
"""
import argparse
import math
import os
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(os.path.dirname(HERE))
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument("--pct", type=int, default=50)
ap.add_argument("--anim", action="store_true", help="render the full 120-frame animation")
ap.add_argument("--out", default=None)
args = ap.parse_args(argv)

CARD = {"title": "Refer a Friend", "category": "OTHER EVERGREEN", "num": "No. 01"}
CATS = {  # tab colours, one per category in campaign-master.csv
    "Seasonal & Calendar": (0.89, 0.34, 0.18), "Educational": (0.18, 0.52, 0.67), "Other evergreen": (0.23, 0.70, 0.45),
    "Social Proof": (0.95, 0.76, 0.31), "Product & Collection": (0.48, 0.37, 0.65), "Sales & Promotional": (0.91, 0.29, 0.54),
    "Community & Brand": (0.95, 0.55, 0.16),
}
HERO_COL = CATS["Other evergreen"]
F_BOLD = r"C:\Windows\Fonts\georgiab.ttf"
F_MONO = r"C:\Windows\Fonts\consolab.ttf"
F_SANS = r"C:\Windows\Fonts\arialbd.ttf"

CW, CH, CT = 0.100, 0.062, 0.0006   # card width (along axle), height (radial), thickness
R0 = 0.030                           # inner radius (card bottom edge)
NCARD = 30
AXLE_Z = 0.0

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection


def srgb(c):
    return tuple(x ** 2.2 for x in c) + (1,)


def material(name, color, rough=0.6, metal=0.0, emit=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = srgb(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


M_CARD = material("MAT_CARD", (0.95, 0.92, 0.84), 0.75)
M_INK = material("MAT_INK", (0.05, 0.05, 0.06), 0.5)
M_INK_SOFT = material("MAT_INK_SOFT", (0.55, 0.53, 0.50), 0.6)
M_RULE = material("MAT_RULE", (0.78, 0.55, 0.55), 0.6)
M_METAL = material("MAT_METAL", (0.16, 0.16, 0.18), 0.35, 1.0)
M_BASE = material("MAT_BASE", (0.08, 0.08, 0.09), 0.45)
M_TAB = {k: material("MAT_TAB_" + k, c, 0.55) for k, c in CATS.items()}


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


def make_card(name, tab_mat, tab_x, face="?", hero=False):
    """Card in local XY (x = along axle, y = radial up from bottom edge), face toward +Z. Origin = bottom-centre edge."""
    c = box(name, (CW, CH, CT), (0, 0, 0), M_CARD)
    c.data.transform(Matrix.Translation((0, CH / 2, 0)))
    # coloured tab on the top edge
    box(name + "_TAB", (0.022, 0.009, CT), (tab_x, CH + 0.0045, 0), tab_mat, c)
    # the faint top rule of an index card
    box(name + "_RULE", (CW * 0.9, 0.0005, 0.0002), (0, CH - 0.013, CT / 2 + 0.0001), M_RULE, c)
    z = CT / 2 + 0.0002
    if hero:
        text(name + "_CAT", CARD["category"], F_SANS, 0.0055, (-CW / 2 + 0.007, CH - 0.004, z), material("MAT_CATINK", HERO_COL, 0.5), c)
        text(name + "_NUM", CARD["num"], F_MONO, 0.0052, (CW / 2 - 0.007, CH - 0.0035, z), M_INK_SOFT, c, align="RIGHT")
        text(name + "_TITLE", CARD["title"], F_BOLD, 0.0125, (0, CH - 0.019, z), M_INK, c, align="CENTER", width=CW * 0.86)
        text(name + "_SERIES", "GUESS LESS", F_SANS, 0.0042, (0, 0.010, z), M_INK_SOFT, c, align="CENTER")
    else:
        text(name + "_Q", face, F_BOLD, 0.040, (0, CH - 0.012, z), M_INK, c, align="CENTER")
    return c


# ---------------------------------------------------------------- the file
RIG = bpy.data.objects.new("FILE_RIG", None)      # whole file: arrival move
col.objects.link(RIG)
WHEEL = bpy.data.objects.new("WHEEL", None)       # spins about X
col.objects.link(WHEEL)
WHEEL.parent = RIG
cat_list = list(CATS)
cards = []
for i in range(NCARD):
    tab_x = (-0.032, -0.008, 0.016, 0.034)[i % 4]
    c = make_card(f"CARD_{i:02d}", M_TAB[cat_list[(i * 3) % 7]], tab_x)
    c.parent = WHEEL
    a = 2 * math.pi * i / NCARD
    # radial: card's local +Y points away from the axle, at angle a around X (a=0 straight up), face toward -Y side
    c.matrix_parent_inverse = Matrix.Identity(4)
    rot = Matrix.Rotation(a, 4, "X") @ Matrix.Rotation(math.radians(90), 4, "X")  # Y->up, face->camera
    c.matrix_basis = rot @ Matrix.Translation((0, R0, 0))
    cards.append(c)
# side discs, axle, stand
for sx in (-1, 1):
    me = bpy.data.meshes.new("DISC")
    d = bpy.data.objects.new("DISC", me)
    col.objects.link(d)
    import bmesh
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=48, radius1=R0 * 0.95, radius2=R0 * 0.95, depth=0.004)
    bm.to_mesh(me)
    me.materials.append(M_METAL)
    d.rotation_euler = (0, math.radians(90), 0)
    d.location = (sx * (CW / 2 + 0.004), 0, 0)
    d.parent = WHEEL
axle = box("AXLE", (CW + 0.05, 0.006, 0.006), (0, 0, 0), M_METAL, RIG)
for sx in (-1, 1):
    box("ARM", (0.006, 0.010, 0.085), (sx * (CW / 2 + 0.022), 0, -0.042), M_METAL, RIG)
box("FOOT", (CW + 0.07, 0.11, 0.010), (0, 0, -0.088), M_BASE, RIG)
for o in [o for o in col.objects if o.parent is None and o not in (RIG,)]:
    pass

# hero card (separate so it can leave the file). Slot k = the card that ends on top.
HERO = make_card("HERO", M_TAB["Other evergreen"], 0.016, hero=True)

# ---------------------------------------------------------------- camera + lights
camd = bpy.data.cameras.new("CAM")
camd.lens = 85
camd.sensor_fit = "VERTICAL"
camd.sensor_height = 36
camd.dof.use_dof = True
camd.dof.aperture_fstop = 4.0
cam = bpy.data.objects.new("CAM", camd)
col.objects.link(cam)
scene.camera = cam
TARGET = Vector((0, 0, 0.045))
ELEV = math.radians(24)
AZ = math.radians(38)


def place_cam(dist, target=TARGET):
    cam.location = target + Vector((math.sin(AZ) * math.cos(ELEV), -math.cos(AZ) * math.cos(ELEV), math.sin(ELEV))) * dist
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()


def area(name, loc, power, size, color, target=(0, 0, 0)):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy, ld.size, ld.color = power, size, color
    lo = bpy.data.objects.new(name, ld)
    col.objects.link(lo)
    lo.location = loc
    lo.rotation_euler = (lo.location - Vector(target)).to_track_quat("Z", "Y").to_euler()


area("KEY", (-0.6, -0.6, 0.9), 60, 0.6, (1.0, 0.93, 0.84))
area("FILL", (0.8, -0.7, 0.2), 12, 0.8, (0.85, 0.9, 1.0))
area("RIM", (0.3, 0.7, 0.5), 45, 0.4, (0.9, 0.95, 1.0))
world = bpy.data.worlds.new("W")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.05, 0.05, 0.06, 1)

scene.render.engine = "BLENDER_EEVEE"
scene.eevee.taa_render_samples = 48
scene.render.film_transparent = True
scene.render.resolution_x, scene.render.resolution_y = 1080, 1920
scene.render.resolution_percentage = args.pct
scene.view_settings.view_transform = "AgX"
scene.render.use_motion_blur = True
scene.render.motion_blur_shutter = 0.5

# ---------------------------------------------------------------- poses
K = 7  # wheel slot that lands on top


def wheel_angle_for_top(slot, extra_deg=0.0):
    return -2 * math.pi * slot / NCARD + math.radians(extra_deg)


def slot_matrix(slot):
    bpy.context.view_layer.update()
    return cards[slot].matrix_world.copy()


def hero_front_matrix(dist, dx=0.0, dz=0.0, tilt_back_deg=0.0):
    """Card face-on to the camera, centred (origin at bottom edge so shift down by half height)."""
    bpy.context.view_layer.update()
    m = cam.matrix_world @ Matrix.Translation((dx, dz - CH / 2, -dist))
    return m @ Matrix.Rotation(math.radians(-tilt_back_deg), 4, "X")


def lerp_matrix(a, b, t, lift=0.0):
    la, ra, _ = a.decompose()
    lb, rb, _ = b.decompose()
    loc = la.lerp(lb, t) + Vector((0, 0, lift * math.sin(math.pi * t)))
    return Matrix.LocRotScale(loc, ra.slerp(rb, t), None)


def set_spin(angle, speed_deg_per_frame, f=10):
    """Key the wheel at frames f and f+1 so the still gets real motion blur for that spin speed."""
    WHEEL.animation_data_clear()
    WHEEL.rotation_euler = (angle, 0, 0)
    WHEEL.keyframe_insert("rotation_euler", index=0, frame=f)
    WHEEL.rotation_euler = (angle + math.radians(speed_deg_per_frame), 0, 0)
    WHEEL.keyframe_insert("rotation_euler", index=0, frame=f + 1)
    from bpy_extras.anim_utils import action_get_channelbag_for_slot
    ad = WHEEL.animation_data
    for fc in action_get_channelbag_for_slot(ad.action, ad.action_slot).fcurves:
        for k in fc.keyframe_points:
            k.interpolation = "LINEAR"
    scene.frame_set(f)


outdir = os.path.join(HERE, "frames")
os.makedirs(outdir, exist_ok=True)


def shot(label):
    scene.render.filepath = os.path.join(outdir, f"{label}.png")
    bpy.ops.render.render(write_still=True)
    print("[gl]", label)


CAM_FAR, CAM_MID, CAM_NEAR = 0.95, 0.82, 0.74
HERO_D = 0.50

# ---------------------------------------------------------------- full animation (--anim)
def ease_out3(u):
    return 1 - (1 - u) ** 3


def smooth(u):
    u = min(max(u, 0.0), 1.0)
    return u * u * (3 - 2 * u)


def span(f, a, b):
    return min(max((f - a) / (b - a), 0.0), 1.0)


def set_vis(objs, frame, hidden):
    for o in objs:
        o.hide_render = hidden
        o.keyframe_insert("hide_render", frame=frame)


def render_anim(out):
    F_STOP, F_LIFT0, F_LIFT1, F_EXIT0, F_EXIT1 = 52, 55, 72, 100, 117
    SPIN_T = math.radians(381)                     # 22 deg/frame at f1, cubic ease-out to a stop at F_STOP
    END_A = wheel_angle_for_top(K)
    RIG.rotation_mode = "XYZ"
    HERO.rotation_mode = "QUATERNION"
    WHEEL.animation_data_clear()
    hero_all = [HERO] + list(HERO.children)
    q = text("HERO_Q", "?", F_BOLD, 0.030, (0, CH - 0.017, CT / 2 + 0.0002), M_INK, HERO, align="CENTER")
    hero_text = [o for o in HERO.children if o.type == "FONT" and o is not q]
    slot_all = [cards[K]] + list(cards[K].children)
    # visibility: card K swaps for the hero at the stop; '?' cuts to the title mid-turn; hero gone at the end
    set_vis(hero_all + [q], 1, True)
    set_vis(slot_all, 1, False)
    set_vis(slot_all, F_STOP, True)
    set_vis(hero_all + [q], F_STOP, False)
    set_vis(hero_text, F_STOP, True)
    set_vis([q], 62, True)
    set_vis(hero_text, 62, False)
    set_vis(hero_all, F_EXIT1 + 1, True)

    M_SLOT = None
    prev_q = None
    for f in range(1, 121):
        scene.frame_set(f)
        # file arrival (ease out), sink behind the hero, then drop out of frame
        a = ease_out3(span(f, 1, 18))
        s = smooth(span(f, 62, 92))
        x = span(f, 98, 118) ** 2.4
        RIG.location = (-0.07 * (1 - a), 0.03 * s + 0.03 * x, -0.10 * (1 - a) - 0.05 * s - 0.30 * x)
        RIG.rotation_euler = (0, 0, math.radians(-25) * (1 - a))
        RIG.keyframe_insert("location", frame=f)
        RIG.keyframe_insert("rotation_euler", frame=f)
        # wheel: one long decelerating spin into the stop
        u = span(f, 1, F_STOP)
        WHEEL.rotation_euler = (END_A - SPIN_T * (1 - u) ** 3, 0, 0)
        WHEEL.keyframe_insert("rotation_euler", index=0, frame=f)
        # camera: far -> near over the spin, then a slow push to the end
        dist = CAM_FAR + (CAM_NEAR - CAM_FAR) * smooth(span(f, 1, 55)) - 0.04 * smooth(span(f, 55, 120))
        place_cam(dist)
        cam.keyframe_insert("location", frame=f)
        cam.keyframe_insert("rotation_euler", frame=f)
        bpy.context.view_layer.update()
        if f == F_STOP:
            M_SLOT = cards[K].matrix_world.copy()
        # hero card
        if f < F_STOP:
            m = None
        elif f <= F_LIFT0:
            m = M_SLOT
        elif f <= F_LIFT1:
            t = ease_out3(smooth(span(f, F_LIFT0, F_LIFT1)))
            m = lerp_matrix(M_SLOT, hero_front_matrix(HERO_D), t, lift=0.05)
        else:
            e = span(f, F_EXIT0, F_EXIT1) ** 2.6       # ease in: gathers speed as it leaves
            m = hero_front_matrix(HERO_D, dz=-0.24 * e, tilt_back_deg=35 * e)
        if m is not None:
            loc, rot, _ = m.decompose()
            if prev_q is not None and prev_q.dot(rot) < 0:
                rot.negate()
            prev_q = rot
            HERO.location = loc
            HERO.rotation_quaternion = rot
            HERO.keyframe_insert("location", frame=f)
            HERO.keyframe_insert("rotation_quaternion", frame=f)
        # focus: the wheel, then the hero; aperture opens as the file sinks
        bpy.context.view_layer.update()
        tgt = HERO.matrix_world.translation if f >= F_STOP else RIG.matrix_world @ Vector((0, 0, 0.045))
        camd.dof.use_dof = True
        camd.dof.focus_object = None
        camd.dof.focus_distance = (tgt - cam.matrix_world.translation).length
        camd.dof.keyframe_insert("focus_distance", frame=f)
        camd.dof.aperture_fstop = 4.0 - 1.2 * smooth(span(f, 70, 88))
        camd.dof.keyframe_insert("aperture_fstop", frame=f)
    from bpy_extras.anim_utils import action_get_channelbag_for_slot
    for idb in (RIG, WHEEL, cam, HERO, camd):
        ad = idb.animation_data
        if ad and ad.action:
            for fc in action_get_channelbag_for_slot(ad.action, ad.action_slot).fcurves:
                if fc.data_path != "hide_render":
                    for k in fc.keyframe_points:
                        k.interpolation = "LINEAR"
    os.makedirs(out, exist_ok=True)
    scene.frame_start, scene.frame_end = 1, 120
    scene.render.fps = 30
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = os.path.join(out, "f")
    bpy.ops.render.render(animation=True)
    print("[gl] animation done", out)


if args.anim:
    render_anim(args.out or os.path.join(ROOT_DIR, "cache", "guess-less-anim"))
    raise SystemExit(0)


# 1 enter: file swings in from below-left, already spinning
place_cam(CAM_FAR)
RIG.location = (-0.07, 0, -0.10)
RIG.rotation_euler = (0, 0, math.radians(-25))
HERO.hide_render = True
for ch in HERO.children:
    ch.hide_render = True
set_spin(wheel_angle_for_top(K, 200), 22)
camd.dof.focus_object = RIG
shot("01_enter")

# 2 spin: centred, fast flip with blur, slowing
RIG.location = (0, 0, 0)
RIG.rotation_euler = (0, 0, 0)
place_cam(CAM_MID)
set_spin(wheel_angle_for_top(K, 90), 14)
shot("02_spin")

# 3 stop on the card: hero takes the place of slot K
place_cam(CAM_NEAR)
set_spin(wheel_angle_for_top(K), 0.0)
cards[K].hide_render = True
for ch in cards[K].children:
    ch.hide_render = True
HERO.hide_render = False
for ch in HERO.children:
    ch.hide_render = False
M_SLOT = slot_matrix(K)
HERO.matrix_world = M_SLOT
# show the "?" still on it at the stop: hide hero text, show a ? (simple: temporary ? object)
q = text("HERO_Q", "?", F_BOLD, 0.030, (0, CH - 0.017, CT / 2 + 0.0002), M_INK, HERO, align="CENTER")
hero_text = [o for o in HERO.children if o.name.startswith("HERO_") and o.type == "FONT" and o is not q]
for o in hero_text:
    o.hide_render = True
camd.dof.focus_object = HERO
shot("03_stop")

# 4 lift and turn: halfway from the slot to face-on, lifted, "?" wiping to the title
M_FRONT = hero_front_matrix(HERO_D)
HERO.matrix_world = lerp_matrix(M_SLOT, M_FRONT, 0.55, lift=0.05)
q.hide_render = True
for o in hero_text:
    o.hide_render = False
shot("04_lift")

# 5 hero: face-on, file sinks away and blurs
RIG.location = (0, 0.03, -0.05)
HERO.matrix_world = hero_front_matrix(HERO_D)
camd.dof.aperture_fstop = 2.8
shot("05_hero")

# 6 exit: tilts back and slides down out of frame
HERO.matrix_world = hero_front_matrix(HERO_D, dz=-0.075, tilt_back_deg=35)
shot("06_exit")
