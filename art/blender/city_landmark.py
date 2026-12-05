"""The Vibe Tribe mark as a monumental plaza sculpture (code-modelled from
public/brand/vibe-tribe-mark.svg): a glass plaza tile with a teal light edge, the golden
arch turned to face the camera, and the 'signal' (dot + arc) above it.
Canvas = the PLAZA canvas (1024 x 1024, the 2x2 diamond's top vertex at (512, 512)).
  -> art/renders/city/landmark-logo.png (+ -lights.png)"""
import os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy, bmesh
import vt_scene as vt
import vt_city as C
from vt_scene import box, cyl, sphere, emit, hex_rgb

OUT = os.path.join(HERE, "..", "renders", "city")
vt.begin(tiles=2, floor=False, lines=False)

# glass tile plinth (2.6 x 2.6) with a teal light edge
g = bpy.data.materials.new("tile_glass")
g.use_nodes = True
p = g.node_tree.nodes.get("Principled BSDF")
p.inputs["Base Color"].default_value = (*hex_rgb("#1A2433"), 1)
p.inputs["Roughness"].default_value = 0.05
p.inputs["Coat Weight"].default_value = 1.0
p.inputs["Metallic"].default_value = 0.2
S = 2.8
box("tile", (S, S, 0.28), (0, 0, 0), g)
teal = emit("teal_edge", "#72C6BD", 3.0)
for (sx, sy, lx, ly) in ((S, 0.04, 0, -S / 2), (S, 0.04, 0, S / 2), (0.04, S, -S / 2, 0), (0.04, S, S / 2, 0)):
    o = box("edge", (sx, sy, 0.035), (lx, ly, 0.27), teal)
    o["vt_light"] = True
# cross lines on the tile (as in the mark)
for a in (45, -45):
    o = box("cross", (S * 1.25, 0.025, 0.006), (0, 0, 0.282), emit("teal_soft", "#72C6BD", 1.2), rot_z=a)
    o["vt_light"] = True

# golden arch, facing the camera (its plane is perpendicular to the view)
gold = bpy.data.materials.new("gold")
gold.use_nodes = True
q = gold.node_tree.nodes.get("Principled BSDF")
q.inputs["Base Color"].default_value = (*hex_rgb("#F2C06B"), 1)
q.inputs["Metallic"].default_value = 1.0
q.inputs["Roughness"].default_value = 0.22
q.inputs["Coat Weight"].default_value = 0.4
arch = vt.poly_prism("arch", vt.arch_pts(2.0, 3.1, 0.47, 32), 0.42, (0, 0, 0.28), gold, axis="y")
arch.rotation_euler = (0, 0, math.radians(45))
inner = vt.poly_prism("arch_glow", vt.arch_pts(1.06, 2.62, 0.035, 32), 0.44, (0, 0, 0.28), emit("arch_light", "#FFE7C2", 3.0), axis="y")
inner.rotation_euler = (0, 0, math.radians(45))
inner["vt_light"] = True

# the signal: a teal dot and an arc above the arch
dot = sphere("signal", 0.13, (0, 0, 3.95), emit("signal", "#9BE7DE", 3.0), seg=16, rings=10)
dot["vt_light"] = True
bm = bmesh.new()
bmesh.ops.create_circle(bm, cap_ends=False, segments=24, radius=0.55)
me = bpy.data.meshes.new("arc")
bm.to_mesh(me)
for v in list(me.vertices):
    pass
arc = bpy.data.objects.new("arc", me)
vt.STATE["noline"].objects.link(arc)
bm2 = bmesh.new()
bm2.from_mesh(me)
bmesh.ops.delete(bm2, geom=[v for v in bm2.verts if v.co.y < 0.2], context="VERTS")
bm2.to_mesh(me)
arc.location = (0, 0, 3.8)
arc.rotation_euler = (math.radians(90), 0, math.radians(45))
sk = arc.modifiers.new("skin", "SKIN")
for v in me.skin_vertices[0].data:
    v.radius = (0.045, 0.045)
arc.data.materials.append(emit("signal_arc", "#72C6BD", 2.0))
arc["vt_light"] = True
vt.point_light("arch_glow", (0.6, -0.6, 1.6), "#FFD9A8", energy=200, radius=0.8)

vt.STATE["mask"] = []
vt.finish("landmark-logo", OUT)
C._pass(os.path.join(OUT, "landmark-logo-lights.png"), lambda o, r: "#FFE7C2" if (o.get("vt_light") and "arch" in o.name) else ("#72C6BD" if o.get("vt_light") else None))
