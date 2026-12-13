"""Storyboard stills for 'Hot Take' (9x16): HOT / TAKE rises in, heats, catches fire, burns away, leaves smoke.

Run: Z:\\BLENDER\\blender.exe -b --factory-startup -P stills.py [-- --res 96 --pct 50 --samples 48]
Low-res Mantaflow gas sim in replay mode (simulated by stepping the frames), Cycles, transparent film.
Renders the beat frames into frames/. Not the template: a first look at the look and the timing.
"""
import argparse
import math
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument("--res", type=int, default=110)
ap.add_argument("--pct", type=int, default=50)
ap.add_argument("--samples", type=int, default=48)
ap.add_argument("--frames", default="12,28,45,60,74,92,112")
args = ap.parse_args(argv)

FONT = r"C:\Windows\Fonts\ariblk.ttf"
WORDS = [("HOT", 0.30, 1), ("TAKE", -0.30, 4)]  # word, centre z, rise-in start frame
SIZE = 0.52
IGNITE, PEAK, OUT = 36, 58, 84          # fuel on / peak / off
BURN_START, BURN_END = 50, 92           # burn front travels bottom -> top
HEAT_START, HEAT_END = 15, 38           # pre-glow

# ---------------------------------------------------------------- reset
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.frame_start, scene.frame_end = 1, 120
scene.render.fps = 30


def key_bezier(idblock):
    ad = idblock.animation_data
    if ad and ad.action:
        for fc in getattr(ad.action, "fcurves", []):
            for k in fc.keyframe_points:
                k.interpolation = "BEZIER"
                k.handle_left_type = k.handle_right_type = "AUTO_CLAMPED"


# ---------------------------------------------------------------- text
font = bpy.data.fonts.load(FONT)
words = []
for w, zc, f0 in WORDS:
    cu = bpy.data.curves.new(w, "FONT")
    cu.body = w
    cu.font = font
    cu.size = SIZE
    cu.align_x, cu.align_y = "CENTER", "CENTER"
    cu.extrude = 0.055
    cu.bevel_depth = 0.008
    cu.bevel_resolution = 2
    ob = bpy.data.objects.new(w, cu)
    scene.collection.objects.link(ob)
    ob.rotation_euler = (math.radians(90), 0, 0)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    ob.select_set(False)
    # rise in: from 0.35 below, 11 frames, ease-out (no overshoot)
    ob.location = (0, 0, zc - 0.35)
    ob.keyframe_insert("location", index=2, frame=f0)
    ob.location = (0, 0, zc)
    ob.keyframe_insert("location", index=2, frame=f0 + 11)
    fc = ob.animation_data.action
    words.append(ob)
def fcurves_of(idb):
    from bpy_extras.anim_utils import action_get_channelbag_for_slot
    ad = idb.animation_data
    cb = action_get_channelbag_for_slot(ad.action, ad.action_slot)
    return list(cb.fcurves) if cb else []


for ob in words:
    for fc in fcurves_of(ob):
        k0, k1 = fc.keyframe_points
        k0.interpolation = "BEZIER"
        k0.handle_right_type = "FREE"
        k1.handle_left_type = "FREE"
        # fast then slow: leave k0 steep, flatten into k1
        k0.handle_right = (k0.co.x + 2, k0.co.y + (k1.co.y - k0.co.y) * 0.55)
        k1.handle_left = (k1.co.x - 6, k1.co.y)

scene.frame_set(60)
bpy.context.view_layer.update()
zs = [(ob.matrix_world @ v.co).z for ob in words for v in ob.data.vertices]
ZMIN, ZMAX = min(zs), max(zs)
xs = [(ob.matrix_world @ v.co).x for ob in words for v in ob.data.vertices]
print("[ht] text bounds x", min(xs), max(xs), "z", ZMIN, ZMAX)

# ---------------------------------------------------------------- burn material
mat = bpy.data.materials.new("MAT_HOTTEXT")
mat.use_nodes = True
nt = mat.node_tree
N, L = nt.nodes, nt.links
N.clear()
out = N.new("ShaderNodeOutputMaterial")
geo = N.new("ShaderNodeNewGeometry")
sep = N.new("ShaderNodeSeparateXYZ")
L.new(geo.outputs["Position"], sep.inputs[0])
noise = N.new("ShaderNodeTexNoise")
noise.inputs["Scale"].default_value = 3.5
noise.inputs["Detail"].default_value = 4
L.new(geo.outputs["Position"], noise.inputs["Vector"])


def math_node(op, a=None, b=None, va=0.0, vb=0.0, clamp=False):
    n = N.new("ShaderNodeMath")
    n.operation = op
    n.use_clamp = clamp
    if a is not None:
        L.new(a, n.inputs[0])
    else:
        n.inputs[0].default_value = va
    if b is not None:
        L.new(b, n.inputs[1])
    else:
        n.inputs[1].default_value = vb
    return n.outputs[0]


hz = math_node("MULTIPLY", math_node("SUBTRACT", sep.outputs["Z"], vb=ZMIN), vb=1.0 / (ZMAX - ZMIN))  # 0 bottom .. 1 top
nz = math_node("MULTIPLY", math_node("SUBTRACT", noise.outputs["Fac"], vb=0.5), vb=0.45)
h = math_node("ADD", hz, nz)
burn = N.new("ShaderNodeValue")
burn.name = "BURN"
heat = N.new("ShaderNodeValue")
heat.name = "HEAT"
d = math_node("SUBTRACT", h, burn.outputs[0])                     # <0 burnt away
alive = math_node("GREATER_THAN", d, vb=0.0)
ember = math_node("SUBTRACT", va=1.0, b=math_node("DIVIDE", d, vb=0.06), clamp=True)   # 1 at the front, 0 above 0.06
char = math_node("SUBTRACT", va=1.0, b=math_node("DIVIDE", d, vb=0.22), clamp=True)    # wider band of charring
# pre-glow at the bottom of each letter (fades with height), scaled by HEAT
tc = N.new("ShaderNodeTexCoord")
sepg = N.new("ShaderNodeSeparateXYZ")
L.new(tc.outputs["Generated"], sepg.inputs[0])
low = math_node("SUBTRACT", va=1.0, b=math_node("DIVIDE", sepg.outputs["Z"], vb=0.3), clamp=True)
glow = math_node("MULTIPLY", math_node("MULTIPLY", math_node("POWER", low, vb=2.0), heat.outputs[0]), vb=1.8)

bsdf = N.new("ShaderNodeBsdfPrincipled")
bsdf.inputs["Roughness"].default_value = 0.6
cmix = N.new("ShaderNodeMix")
cmix.data_type = "RGBA"
cmix.inputs["A"].default_value = (0.055, 0.052, 0.05, 1)   # charcoal letter
cmix.inputs["B"].default_value = (0.008, 0.006, 0.005, 1)  # char
L.new(char, cmix.inputs["Factor"])
L.new(cmix.outputs["Result"], bsdf.inputs["Base Color"])
ramp = N.new("ShaderNodeValToRGB")  # ember colour by intensity
ramp.color_ramp.elements[0].color = (0.6, 0.05, 0.0, 1)
ramp.color_ramp.elements[1].color = (1.0, 0.75, 0.3, 1)
emis_amt = math_node("MAXIMUM", ember, glow)
L.new(emis_amt, ramp.inputs["Fac"])
L.new(ramp.outputs["Color"], bsdf.inputs["Emission Color"])
L.new(math_node("MULTIPLY", math_node("POWER", emis_amt, vb=1.6), vb=18.0), bsdf.inputs["Emission Strength"])
transp = N.new("ShaderNodeBsdfTransparent")
mix = N.new("ShaderNodeMixShader")
L.new(alive, mix.inputs["Fac"])
L.new(transp.outputs[0], mix.inputs[1])
L.new(bsdf.outputs[0], mix.inputs[2])
L.new(mix.outputs[0], out.inputs["Surface"])
for ob in words:
    ob.data.materials.append(mat)


def key_value(node, pts):
    for f, v in pts:
        node.outputs[0].default_value = v
        node.outputs[0].keyframe_insert("default_value", frame=f)


key_value(burn, [(1, -0.35), (BURN_START, -0.35), (BURN_END, 1.35)])
key_value(heat, [(1, 0.0), (HEAT_START, 0.0), (HEAT_END, 0.55), (BURN_END, 0.55)])

# ---------------------------------------------------------------- fluid
for ob in words:
    m = ob.modifiers.new("FLOW", "FLUID")
    m.fluid_type = "FLOW"
    fs = m.flow_settings
    fs.flow_type = "BOTH"
    fs.flow_behavior = "INFLOW"
    fs.flow_source = "MESH"
    fs.surface_distance = 0.07
    fs.volume_density = 0.6
    fs.smoke_color = (0.32, 0.31, 0.30)
    for f, dens, fuel, temp in [(1, 0, 0, 0), (IGNITE - 1, 0, 0, 0), (IGNITE + 6, 0.6, 2.0, 1.5),
                                 (PEAK, 1.0, 3.0, 2.0), (OUT - 8, 0.8, 1.5, 1.5), (OUT, 0, 0, 0)]:
        fs.density, fs.fuel_amount, fs.temperature = dens, fuel, temp
        for p in ("density", "fuel_amount", "temperature"):
            fs.keyframe_insert(p, frame=f)

bpy.ops.mesh.primitive_cube_add()
dom = bpy.context.object
dom.name = "FIRE_DOMAIN"
# x -1.05..1.05, y -0.45..0.45, z ZMIN-0.25 .. 2.4
z0, z1 = ZMIN - 0.25, 2.4
dom.location = (0, 0, (z0 + z1) / 2)
dom.scale = (1.05, 0.45, (z1 - z0) / 2)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
dm = dom.modifiers.new("FLUID", "FLUID")
dm.fluid_type = "DOMAIN"
ds = dm.domain_settings
ds.domain_type = "GAS"
ds.resolution_max = args.res
ds.cache_type = "REPLAY"
ds.cache_directory = os.path.join(ROOT, "cache", "hot-take-stills")
ds.cache_frame_start, ds.cache_frame_end = 1, 120
ds.use_dissolve_smoke = True
ds.dissolve_speed = 90
ds.use_dissolve_smoke_log = True
ds.alpha = 0.6               # smoke density buoyancy
ds.beta = 0.8
ds.time_scale = 0.7               # heat buoyancy
ds.vorticity = 0.12
ds.burning_rate = 0.85
ds.flame_smoke = 1.2
ds.flame_vorticity = 0.6
ds.use_adaptive_domain = False

vm = bpy.data.materials.new("MAT_FIRE")
vm.use_nodes = True
vt = vm.node_tree
VN, VL = vt.nodes, vt.links
VN.clear()
vout = VN.new("ShaderNodeOutputMaterial")
pv = VN.new("ShaderNodeVolumePrincipled")
pv.inputs["Color"].default_value = (0.16, 0.155, 0.15, 1)
a_d = VN.new("ShaderNodeAttribute"); a_d.attribute_name = "density"
a_f = VN.new("ShaderNodeAttribute"); a_f.attribute_name = "flame"
mden = VN.new("ShaderNodeMath"); mden.operation = "MULTIPLY"; mden.inputs[1].default_value = 14.0
VL.new(a_d.outputs["Fac"], mden.inputs[0])
VL.new(mden.outputs[0], pv.inputs["Density"])
fr = VN.new("ShaderNodeValToRGB")
fr.color_ramp.elements[0].position = 0.0
fr.color_ramp.elements[0].color = (0.25, 0.01, 0.0, 1)
e = fr.color_ramp.elements.new(0.5); e.color = (1.0, 0.22, 0.01, 1)
fr.color_ramp.elements[1].position = 1.0
fr.color_ramp.elements[1].color = (1.0, 0.45, 0.08, 1)
tmap = VN.new("ShaderNodeMapRange")
tmap.inputs["From Min"].default_value = 0.0
tmap.inputs["From Max"].default_value = 1.0
VL.new(a_f.outputs["Fac"], tmap.inputs["Value"])
VL.new(tmap.outputs["Result"], fr.inputs["Fac"])
VL.new(fr.outputs["Color"], pv.inputs["Emission Color"])
mfl = VN.new("ShaderNodeMath"); mfl.operation = "MULTIPLY"; mfl.inputs[1].default_value = 70.0
pw = VN.new("ShaderNodeMath"); pw.operation = "POWER"; pw.inputs[1].default_value = 1.5
VL.new(tmap.outputs["Result"], pw.inputs[0])
VL.new(pw.outputs[0], mfl.inputs[0])
VL.new(mfl.outputs[0], pv.inputs["Emission Strength"])
VL.new(pv.outputs[0], vout.inputs["Volume"])
dom.data.materials.append(vm)

# ---------------------------------------------------------------- camera + light
frame_h = 3.0
cam_d = 10.0
camd = bpy.data.cameras.new("CAM")
camd.lens = 85
camd.sensor_fit = "VERTICAL"
camd.sensor_height = 85 * frame_h / cam_d
cam = bpy.data.objects.new("CAM", camd)
scene.collection.objects.link(cam)
scene.camera = cam
# slow push in ~3% over the shot, slight low angle (camera 0.25 m below text centre, aimed at centre)
for f, dist in [(1, cam_d), (120, cam_d * 0.97)]:
    cam.location = (0, -dist, -0.25)
    cam.keyframe_insert("location", frame=f)
cam.rotation_euler = (math.radians(90) + math.atan2(0.25 + 0.12, cam_d), 0, 0)  # aim 0.12 m above text centre: room for the smoke

def area(name, loc, power, size, color, target=(0, 0, 0)):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy, ld.size, ld.color = power, size, color
    lo = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(lo)
    lo.location = loc
    dvec = (lo.location - __import__("mathutils").Vector(target))
    lo.rotation_euler = dvec.to_track_quat("Z", "Y").to_euler()
    return lo

key = area("KEY", (-2.5, -3.5, 3.0), 260, 2.0, (1.0, 0.88, 0.75))
rim = area("RIM", (2.5, 2.5, 2.0), 400, 1.5, (0.75, 0.85, 1.0))
# warm key dims as the fire takes over
for f, v in [(1, 260), (40, 260), (60, 80)]:
    key.data.energy = v
    key.data.keyframe_insert("energy", frame=f)

world = bpy.data.worlds.new("W")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.02, 0.02, 0.025, 1)

# ---------------------------------------------------------------- render
scene.render.engine = "CYCLES"
scene.cycles.samples = args.samples
scene.cycles.use_denoising = True
scene.cycles.volume_step_rate = 1.0
scene.render.film_transparent = True
scene.render.resolution_x, scene.render.resolution_y = 1080, 1920
scene.render.resolution_percentage = args.pct
scene.render.use_motion_blur = False
scene.view_settings.view_transform = "AgX"
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.get_devices()
    for dt in ("OPTIX", "CUDA", "HIP", "ONEAPI"):
        try:
            prefs.compute_device_type = dt
            prefs.get_devices()
            if any(dv.type == dt for dv in prefs.devices):
                for dv in prefs.devices:
                    dv.use = True
                scene.cycles.device = "GPU"
                print("[ht] GPU", dt)
                break
        except TypeError:
            pass
except Exception as ex:  # noqa: BLE001
    print("[ht] CPU", ex)

outdir = os.path.join(HERE, "frames")
os.makedirs(outdir, exist_ok=True)
want = [int(x) for x in args.frames.split(",")]
for f in range(1, max(want) + 1):
    scene.frame_set(f)  # replay cache: stepping frames runs the sim
    if f % 10 == 0 or f in want:
        try:
            fg = dom.evaluated_get(bpy.context.evaluated_depsgraph_get()).modifiers["FLUID"].domain_settings
            print("[ht] f", f, "flame max %.3f density max %.3f heat max %.3f fuel %.3f" % tuple((max(g) if len(g) else -1) for g in (fg.flame_grid, fg.density_grid, fg.heat_grid, fg.fuel_grid if hasattr(fg,"fuel_grid") else [])))
        except Exception as ex:
            print("[ht] probe", ex)
    if f in want:
        scene.render.filepath = os.path.join(outdir, f"f{f:03d}.png")
        bpy.ops.render.render(write_still=True)
        print("[ht] rendered", f)
