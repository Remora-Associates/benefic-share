"""Storyboard stills v2 for 'Hot Take' (9x16): paper-burn look (ref: AE paper burning text tutorial, 2026-12-02).

HOT / TAKE in cream paper burns IN from a few spots (ember edges), holds, a scorch mark starts on one letter, holes
open and spread from several seeds (organic noise edges, thin ember line, brown scorch halo), small flames lick
off the burning edge, embers float up, smoke drifts and thins to an empty frame.

Run: Z:\\BLENDER\\blender.exe -b --factory-startup -P stills.py [-- --res 110 --pct 50 --samples 48 --frames 8,30,...]

How it works:
- One burn field shared by the text shader and the emitter: d = min_i(|p - seed_i| - r_i(t)) + noise.
  d < 0 burnt away, 0 < d < EMBER glowing edge, d < SCORCH browned. Burn-in uses the same with reveal seeds (inverted).
- EMIT: remeshed copy of the text, Geometry Nodes keeps only the burning band -> Mantaflow fire+smoke flow (not rendered).
- EMBERS: Geometry Nodes simulation zone, spawns points on EMIT's band each frame, floats them up, ages them out.
Radii are keyed with identical Value-node keyframes in the shader and in the node group.
"""
import argparse
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument("--res", type=int, default=150)
ap.add_argument("--pct", type=int, default=50)
ap.add_argument("--samples", type=int, default=48)
ap.add_argument("--frames", default="7,30,47,58,68,78,90,104")
ap.add_argument("--all", action="store_true", help="render every frame 1-120 (animatic / final)")
ap.add_argument("--out", default=None, help="output folder (default: frames/)")
args = ap.parse_args(argv)
if args.all:
    args.frames = ",".join(str(i) for i in range(1, 121))

FONT = r"C:\Windows\Fonts\ariblk.ttf"
WORDS = [("HOT", 0.30), ("TAKE", -0.30)]
SIZE = 0.52
NOISE_SCALE, NOISE_AMP = 4.0, 0.09
EMBER, SCORCH = 0.022, 0.11
# reveal seeds: (x, z, frame start, frame end, radius end)
REVEAL = [(-0.32, 0.32, 1, 20, 0.75), (0.25, 0.28, 3, 21, 0.75), (0.30, -0.32, 4, 22, 0.75), (-0.25, -0.28, 6, 22, 0.75)]
# burn-out seeds: (x, z, frame the scorch starts, frame it is fully grown, radius end). r starts at -SCORCH (scorch first, then a hole)
BURN = [(0.05, -0.29, 40, 90, 0.72), (-0.30, 0.33, 50, 90, 0.62), (0.44, 0.30, 56, 90, 0.5), (-0.46, -0.33, 58, 90, 0.5)]
FIRE_ON, FIRE_PEAK, FIRE_OFF = 46, 74, 94

# ---------------------------------------------------------------- reset
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.frame_start, scene.frame_end = 1, 120
scene.render.fps = 30

# ---------------------------------------------------------------- text (static, flat paper)
font = bpy.data.fonts.load(FONT)
words = []
for w, zc in WORDS:
    cu = bpy.data.curves.new(w, "FONT")
    cu.body, cu.font, cu.size = w, font, SIZE
    cu.align_x, cu.align_y = "CENTER", "CENTER"
    cu.extrude = 0.006
    ob = bpy.data.objects.new(w, cu)
    scene.collection.objects.link(ob)
    ob.rotation_euler = (math.radians(90), 0, 0)
    ob.location = (0, 0, zc)
    bpy.context.view_layer.objects.active = ob
    for o in scene.objects:
        o.select_set(o is ob)
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)  # local == world, so GN and shader agree
    words.append(ob)
for o in scene.objects:
    o.select_set(o in words)
bpy.context.view_layer.objects.active = words[0]
bpy.ops.object.join()
TEXT = bpy.context.object
TEXT.name = "TEXT"


def key_radius(node, tag, f0, f1, rend):
    sock = node.outputs[0]
    if tag == "in":
        pts = [(1, -0.2), (f0, -0.05), (f1, rend)]
    else:
        fm = int(f0 + 6 + 0.6 * (f1 - f0 - 6))
        pts = [(1, -SCORCH - 0.06), (f0, -SCORCH - 0.06), (f0 + 6, 0.0), (fm, 0.3 * rend), (f1, rend)]  # slow catch, then it races
    for f, v in pts:
        sock.default_value = v
        sock.keyframe_insert("default_value", frame=f)


# ---------------------------------------------------------------- shared burn field, built into any node tree
def build_field(nt, kind):
    """kind 'shader' or 'geo'. Returns (d_out, d_in, math helper). Radii are keyed Value nodes."""
    N, L = nt.nodes, nt.links
    if kind == "shader":
        pos = N.new("ShaderNodeNewGeometry").outputs["Position"]
    else:
        pos = N.new("GeometryNodeInputPosition").outputs[0]
    noise = N.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = NOISE_SCALE
    noise.inputs["Detail"].default_value = 8
    noise.inputs["Roughness"].default_value = 0.6
    L.new(pos, noise.inputs["Vector"])

    def m(op, a, b):
        n = N.new("ShaderNodeMath")
        n.operation = op
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                L.new(v, n.inputs[i])
        return n.outputs[0]

    nz = m("MULTIPLY", m("SUBTRACT", noise.outputs["Fac"], 0.5), NOISE_AMP * 2)

    def field(seeds, tag):
        acc = None
        for i, (x, z, f0, f1, rend) in enumerate(seeds):
            c = N.new("ShaderNodeCombineXYZ")
            c.inputs[0].default_value, c.inputs[2].default_value = x, z
            dist = N.new("ShaderNodeVectorMath")
            dist.operation = "DISTANCE"
            L.new(pos, dist.inputs[0])
            L.new(c.outputs[0], dist.inputs[1])
            r = N.new("ShaderNodeValue")
            r.name = f"R_{tag}_{i}"
            key_radius(r, tag, f0, f1, rend)
            dd = m("SUBTRACT", dist.outputs["Value"], r.outputs[0])
            acc = dd if acc is None else m("MINIMUM", acc, dd)
        return m("ADD", acc, nz)

    return field(BURN, "out"), field(REVEAL, "in"), m


# ---------------------------------------------------------------- text material
mat = bpy.data.materials.new("MAT_PAPER")
mat.use_nodes = True
nt = mat.node_tree
N, L = nt.nodes, nt.links
N.clear()
out = N.new("ShaderNodeOutputMaterial")
d_out, d_in, m = build_field(nt, "shader")
alive = m("MULTIPLY", m("GREATER_THAN", d_out, 0.0), m("LESS_THAN", d_in, 0.0))
ember_out = m("SUBTRACT", 1.0, m("DIVIDE", d_out, EMBER))
ember_out = m("MINIMUM", m("MULTIPLY", ember_out, m("GREATER_THAN", ember_out, 0.0)), 1.0)
ember_in = m("SUBTRACT", 1.0, m("DIVIDE", m("MULTIPLY", d_in, -1.0), EMBER))
ember_in = m("MINIMUM", m("MULTIPLY", ember_in, m("GREATER_THAN", ember_in, 0.0)), 1.0)
ember = m("MAXIMUM", ember_out, ember_in)
scorch_out = m("MINIMUM", m("MAXIMUM", m("SUBTRACT", 1.0, m("DIVIDE", d_out, SCORCH)), 0.0), 1.0)
scorch_in = m("MINIMUM", m("MAXIMUM", m("SUBTRACT", 1.0, m("DIVIDE", m("MULTIPLY", d_in, -1.0), SCORCH * 0.6)), 0.0), 1.0)
scorch = m("MAXIMUM", scorch_out, scorch_in)

bsdf = N.new("ShaderNodeBsdfPrincipled")
bsdf.inputs["Roughness"].default_value = 0.8
paper = N.new("ShaderNodeValToRGB")  # 0 = clean paper, 0.55 = brown scorch, 0.95 = black char at the edge
cr = paper.color_ramp
cr.elements[0].color = (0.74, 0.60, 0.38, 1)
e = cr.elements.new(0.55)
e.color = (0.30, 0.15, 0.05, 1)
cr.elements[1].position = 0.95
cr.elements[1].color = (0.02, 0.012, 0.008, 1)
L.new(m("POWER", scorch, 1.4), paper.inputs["Fac"])
L.new(paper.outputs["Color"], bsdf.inputs["Base Color"])
eramp = N.new("ShaderNodeValToRGB")
eramp.color_ramp.elements[0].color = (0.6, 0.05, 0.0, 1)
eramp.color_ramp.elements[1].color = (1.0, 0.38, 0.04, 1)
L.new(ember, eramp.inputs["Fac"])
L.new(eramp.outputs["Color"], bsdf.inputs["Emission Color"])
L.new(m("MULTIPLY", m("POWER", ember, 2.5), 7.0), bsdf.inputs["Emission Strength"])
transp = N.new("ShaderNodeBsdfTransparent")
mix = N.new("ShaderNodeMixShader")
L.new(alive, mix.inputs["Fac"])
L.new(transp.outputs[0], mix.inputs[1])
L.new(bsdf.outputs[0], mix.inputs[2])
L.new(mix.outputs[0], out.inputs["Surface"])
TEXT.data.materials.append(mat)

# ---------------------------------------------------------------- EMIT: the burning band (fire flow + ember source)
EMIT = TEXT.copy()
EMIT.data = TEXT.data.copy()
EMIT.data.materials.clear()
EMIT.name = "EMIT"
scene.collection.objects.link(EMIT)
rm = EMIT.modifiers.new("REMESH", "REMESH")
rm.mode = "VOXEL"
rm.voxel_size = 0.007
gn = EMIT.modifiers.new("BAND", "NODES")
g = bpy.data.node_groups.new("GN_BAND", "GeometryNodeTree")
g.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
g.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
gi, go = g.nodes.new("NodeGroupInput"), g.nodes.new("NodeGroupOutput")
gd_out, gd_in, gm = build_field(g, "geo")
# band = the burn-out edge (0 < d_out < 0.05) or the reveal edge (-0.03 < d_in < 0)
band_out = gm("MULTIPLY", gm("GREATER_THAN", gd_out, 0.0), gm("LESS_THAN", gd_out, 0.07))
band_in = gm("MULTIPLY", gm("LESS_THAN", gd_in, 0.0), gm("GREATER_THAN", gd_in, -0.03))
band = gm("MAXIMUM", band_out, band_in)
dele = g.nodes.new("GeometryNodeDeleteGeometry")
dele.domain = "FACE"
inv = g.nodes.new("FunctionNodeCompare")
inv.data_type = "FLOAT"
inv.operation = "LESS_THAN"
g.links.new(band, inv.inputs[0])
inv.inputs[1].default_value = 0.5
g.links.new(gi.outputs[0], dele.inputs["Geometry"])
g.links.new(inv.outputs[0], dele.inputs["Selection"])
g.links.new(dele.outputs[0], go.inputs[0])
gn.node_group = g
EMIT.hide_render = True
fl = EMIT.modifiers.new("FLOW", "FLUID")
fl.fluid_type = "FLOW"
fs = fl.flow_settings
fs.flow_type = "BOTH"
fs.flow_behavior = "INFLOW"
fs.flow_source = "MESH"
fs.surface_distance = 0.12
fs.smoke_color = (0.3, 0.29, 0.28)
for f, dens, fuel, temp in [(1, 0, 0, 0), (FIRE_ON - 1, 0, 0, 0), (FIRE_ON + 4, 0.5, 3.0, 1.6),
                             (FIRE_PEAK, 0.9, 5.0, 2.4), (FIRE_OFF - 8, 0.7, 3.0, 1.8), (FIRE_OFF, 0, 0, 0)]:
    fs.density, fs.fuel_amount, fs.temperature = dens, fuel, temp
    for p in ("density", "fuel_amount", "temperature"):
        fs.keyframe_insert(p, frame=f)

# ---------------------------------------------------------------- EMBERS: simulation zone
EMB = bpy.data.objects.new("EMBERS", bpy.data.meshes.new("EMBERS"))
scene.collection.objects.link(EMB)
em = EMB.modifiers.new("EMBERS", "NODES")
eg = bpy.data.node_groups.new("GN_EMBERS", "GeometryNodeTree")
eg.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
eg.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
EN, EL = eg.nodes, eg.links
ego = EN.new("NodeGroupOutput")
oi = EN.new("GeometryNodeObjectInfo")
oi.inputs["Object"].default_value = EMIT
oi.transform_space = "RELATIVE"
frame = EN.new("GeometryNodeInputSceneTime")
dist = EN.new("GeometryNodeDistributePointsOnFaces")
dist.inputs["Density"].default_value = 450.0
EL.new(oi.outputs["Geometry"], dist.inputs["Mesh"])
seed_i = EN.new("ShaderNodeMath")
seed_i.operation = "FLOOR"
EL.new(frame.outputs["Frame"], seed_i.inputs[0])
EL.new(seed_i.outputs[0], dist.inputs["Seed"])
rnd_life = EN.new("FunctionNodeRandomValue")
rnd_life.data_type = "FLOAT"
rnd_life.inputs["Min"].default_value, rnd_life.inputs["Max"].default_value = 8.0, 30.0
EL.new(seed_i.outputs[0], rnd_life.inputs["Seed"])
st_life = EN.new("GeometryNodeStoreNamedAttribute")
st_life.data_type = "FLOAT"
st_life.inputs["Name"].default_value = "life"
EL.new(dist.outputs["Points"], st_life.inputs["Geometry"])
EL.new(rnd_life.outputs["Value"], st_life.inputs["Value"])
rnd_v = EN.new("FunctionNodeRandomValue")
rnd_v.data_type = "FLOAT_VECTOR"
rnd_v.inputs["Min"].default_value = (-0.004, -0.02, 0.006)
rnd_v.inputs["Max"].default_value = (0.004, -0.004, 0.02)  # drift toward camera so they leave the paper
EL.new(seed_i.outputs[0], rnd_v.inputs["Seed"])
st_vel = EN.new("GeometryNodeStoreNamedAttribute")
st_vel.data_type = "FLOAT_VECTOR"
st_vel.inputs["Name"].default_value = "vel"
EL.new(st_life.outputs[0], st_vel.inputs["Geometry"])
EL.new(rnd_v.outputs["Value"], st_vel.inputs["Value"])

sin_, sout = EN.new("GeometryNodeSimulationInput"), EN.new("GeometryNodeSimulationOutput")
sin_.pair_with_output(sout)
join = EN.new("GeometryNodeJoinGeometry")
EL.new(st_vel.outputs[0], join.inputs[0])
EL.new(sin_.outputs["Geometry"], join.inputs[0])
vel_r = EN.new("GeometryNodeInputNamedAttribute")
vel_r.data_type = "FLOAT_VECTOR"
vel_r.inputs["Name"].default_value = "vel"
wig = EN.new("ShaderNodeTexNoise")
wig.inputs["Scale"].default_value = 6.0
posn = EN.new("GeometryNodeInputPosition")
EL.new(posn.outputs[0], wig.inputs["Vector"])
wsub = EN.new("ShaderNodeVectorMath")
wsub.operation = "SUBTRACT"
wsub.inputs[1].default_value = (0.5, 0.5, 0.5)
EL.new(wig.outputs["Color"], wsub.inputs[0])
wsc = EN.new("ShaderNodeVectorMath")
wsc.operation = "SCALE"
wsc.inputs["Scale"].default_value = 0.012
EL.new(wsub.outputs[0], wsc.inputs[0])
vadd = EN.new("ShaderNodeVectorMath")
vadd.operation = "ADD"
EL.new(vel_r.outputs["Attribute"], vadd.inputs[0])
EL.new(wsc.outputs[0], vadd.inputs[1])
setp = EN.new("GeometryNodeSetPosition")
EL.new(join.outputs[0], setp.inputs["Geometry"])
EL.new(vadd.outputs[0], setp.inputs["Offset"])
age_r = EN.new("GeometryNodeInputNamedAttribute")
age_r.data_type = "FLOAT"
age_r.inputs["Name"].default_value = "age"
age1 = EN.new("ShaderNodeMath")
age1.operation = "ADD"
age1.inputs[1].default_value = 1.0
EL.new(age_r.outputs["Attribute"], age1.inputs[0])
st_age = EN.new("GeometryNodeStoreNamedAttribute")
st_age.data_type = "FLOAT"
st_age.inputs["Name"].default_value = "age"
EL.new(setp.outputs[0], st_age.inputs["Geometry"])
EL.new(age1.outputs[0], st_age.inputs["Value"])
life_r = EN.new("GeometryNodeInputNamedAttribute")
life_r.data_type = "FLOAT"
life_r.inputs["Name"].default_value = "life"
old = EN.new("FunctionNodeCompare")
old.data_type = "FLOAT"
old.operation = "GREATER_THAN"
EL.new(age_r.outputs["Attribute"], old.inputs[0])
EL.new(life_r.outputs["Attribute"], old.inputs[1])
kill = EN.new("GeometryNodeDeleteGeometry")
kill.domain = "POINT"
EL.new(st_age.outputs[0], kill.inputs["Geometry"])
EL.new(old.outputs[0], kill.inputs["Selection"])
EL.new(kill.outputs[0], sout.inputs["Geometry"])
ico = EN.new("GeometryNodeMeshIcoSphere")
ico.inputs["Radius"].default_value = 0.0022
ico.inputs["Subdivisions"].default_value = 1
inst = EN.new("GeometryNodeInstanceOnPoints")
EL.new(sout.outputs["Geometry"], inst.inputs["Points"])
EL.new(ico.outputs["Mesh"], inst.inputs["Instance"])
fade = EN.new("ShaderNodeMath")
fade.operation = "DIVIDE"
EL.new(age_r.outputs["Attribute"], fade.inputs[0])
EL.new(life_r.outputs["Attribute"], fade.inputs[1])
sc = EN.new("ShaderNodeMath")
sc.operation = "SUBTRACT"
sc.use_clamp = True
sc.inputs[0].default_value = 1.0
EL.new(fade.outputs[0], sc.inputs[1])
EL.new(sc.outputs[0], inst.inputs["Scale"])
setm = EN.new("GeometryNodeSetMaterial")
EL.new(inst.outputs[0], setm.inputs["Geometry"])
EL.new(setm.outputs[0], ego.inputs[0])
em.node_group = eg
mem = bpy.data.materials.new("MAT_EMBER")
mem.use_nodes = True
pb = mem.node_tree.nodes["Principled BSDF"]
pb.inputs["Base Color"].default_value = (0, 0, 0, 1)
pb.inputs["Emission Color"].default_value = (1.0, 0.22, 0.02, 1)
pb.inputs["Emission Strength"].default_value = 14.0
setm.inputs["Material"].default_value = mem

# ---------------------------------------------------------------- fire + smoke domain
bpy.context.view_layer.update()
ZMIN = min(v.co.z for v in TEXT.data.vertices)
bpy.ops.mesh.primitive_cube_add()
dom = bpy.context.object
dom.name = "FIRE_DOMAIN"
z0, z1 = ZMIN - 0.2, 2.4
dom.location = (0, 0, (z0 + z1) / 2)
dom.scale = (1.0, 0.4, (z1 - z0) / 2)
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
ds.alpha, ds.beta, ds.time_scale = 0.6, 0.8, 0.7
ds.vorticity = 0.15
ds.burning_rate = 0.9
ds.flame_smoke = 1.0
ds.flame_vorticity = 0.7

vm = bpy.data.materials.new("MAT_FIRE")
vm.use_nodes = True
VN, VL = vm.node_tree.nodes, vm.node_tree.links
VN.clear()
vout = VN.new("ShaderNodeOutputMaterial")
pv = VN.new("ShaderNodeVolumePrincipled")
pv.inputs["Color"].default_value = (0.16, 0.155, 0.15, 1)
a_d = VN.new("ShaderNodeAttribute")
a_d.attribute_name = "density"
a_f = VN.new("ShaderNodeAttribute")
a_f.attribute_name = "flame"
mden = VN.new("ShaderNodeMath")
mden.operation = "MULTIPLY"
mden.inputs[1].default_value = 12.0
VL.new(a_d.outputs["Fac"], mden.inputs[0])
VL.new(mden.outputs[0], pv.inputs["Density"])
fr = VN.new("ShaderNodeValToRGB")
fr.color_ramp.elements[0].color = (0.25, 0.01, 0.0, 1)
e = fr.color_ramp.elements.new(0.5)
e.color = (1.0, 0.22, 0.01, 1)
fr.color_ramp.elements[1].color = (1.0, 0.45, 0.08, 1)
VL.new(a_f.outputs["Fac"], fr.inputs["Fac"])
VL.new(fr.outputs["Color"], pv.inputs["Emission Color"])
pw = VN.new("ShaderNodeMath")
pw.operation = "POWER"
pw.inputs[1].default_value = 1.5
mfl = VN.new("ShaderNodeMath")
mfl.operation = "MULTIPLY"
mfl.inputs[1].default_value = 70.0
VL.new(a_f.outputs["Fac"], pw.inputs[0])
VL.new(pw.outputs[0], mfl.inputs[0])
VL.new(mfl.outputs[0], pv.inputs["Emission Strength"])
VL.new(pv.outputs[0], vout.inputs["Volume"])
dom.data.materials.append(vm)

# ---------------------------------------------------------------- camera + lights
frame_h, cam_d = 3.0, 10.0
camd = bpy.data.cameras.new("CAM")
camd.lens = 85
camd.sensor_fit = "VERTICAL"
camd.sensor_height = 85 * frame_h / cam_d
cam = bpy.data.objects.new("CAM", camd)
scene.collection.objects.link(cam)
scene.camera = cam
for f, dist_ in [(1, cam_d), (120, cam_d * 0.97)]:
    cam.location = (0, -dist_, -0.25)
    cam.keyframe_insert("location", frame=f)
cam.rotation_euler = (math.radians(90) + math.atan2(0.25 + 0.12, cam_d), 0, 0)


def area(name, loc, power, size, color):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy, ld.size, ld.color = power, size, color
    lo = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(lo)
    lo.location = loc
    lo.rotation_euler = Vector(loc).to_track_quat("Z", "Y").to_euler()
    return lo


area("KEY", (-2.5, -3.5, 3.0), 320, 2.5, (1.0, 0.92, 0.82))
area("FILL", (2.5, -3.0, 0.0), 40, 3.0, (0.9, 0.93, 1.0))
world = bpy.data.worlds.new("W")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.02, 0.02, 0.025, 1)

# ---------------------------------------------------------------- render
scene.render.engine = "CYCLES"
scene.cycles.samples = args.samples
scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.render.resolution_x, scene.render.resolution_y = 1080, 1920
scene.render.resolution_percentage = args.pct
scene.view_settings.view_transform = "AgX"
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for dv in prefs.devices:
        dv.use = True
    scene.cycles.device = "GPU"
except Exception as ex:  # noqa: BLE001
    print("[ht] CPU", ex)

outdir = args.out or os.path.join(HERE, "frames")
os.makedirs(outdir, exist_ok=True)
want = [int(x) for x in args.frames.split(",")]
for f in range(1, max(want) + 1):
    scene.frame_set(f)  # replay caches (fluid + GN simulation) advance by stepping frames in order
    if f in want:
        scene.render.filepath = os.path.join(outdir, f"f{f:03d}.png")
        bpy.ops.render.render(write_still=True)
        print("[ht] rendered", f)
