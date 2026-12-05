"""tommyyipxyz — livestream studio: big screen with a play button, camera on a
tripod, ON AIR light box, desk with a computer (mainframe), ring light, plant."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import vt_scene as vt
import vt_props as P
from vt_scene import box, cyl, plane, toon, emit

vt.begin(floor_colors=("#2B2F45", "#33384F"))

# purple studio carpet
P.rug("rug", (0.2, 0.1), 2.6, 2.4, "#4B3F78")

# back partition (upper-right edge) carrying the big screen
P.wall_panel("wallR", -1.75, 1.86, 1.05, 1.86, 2.3, color="#2E3850")
frame = box("screen_frame", (2.3, 0.1, 1.45), (-0.35, 1.76, 0.75), toon("frame", "#141B26"))
scr = plane("big_screen", 2.16, 1.31, (-0.35, 1.70, 0.75 + 1.45 / 2), emit("bigscr", "#1D4A5A", 1.0), "y")
vt.anchor_quad("big_screen", scr)

# ON AIR light box on the left partition
P.wall_panel("wallL", -1.86, -1.2, -1.86, 1.82, 1.1, color="#323C55")
onair_box = box("onair_box", (0.12, 0.9, 0.32), (-1.74, -0.2, 1.45), toon("onair_case", "#141B26"))
onair = plane("onair_face", 0.82, 0.24, (-1.675, -0.2, 1.61), emit("onair", "#5A1C22", 1.0), "x")
vt.anchor_quad("onair", onair)
box("onair_rod", (0.04, 0.04, 0.36), (-1.78, -0.2, 1.1), toon("rod", "#2B3442"))

# desk + computer (mainframe) at the left, facing +X toward the camera side
P.desk("desk", (-1.15, -0.55), w=1.3, d=0.62, facing="x", top="#9A6B47")
mb, ms = P.monitor("pc", (-1.3, -0.4), 0.72, w=0.62, h=0.4, facing="x", screen="#72C6BD")
vt.anchor_quad("pc_screen", ms)
kb = box("keyboard", (0.18, 0.42, 0.025), (-1.0, -0.42, 0.72), toon("kb", "#2B3442"))
tower = box("pc_tower", (0.4, 0.2, 0.46), (-1.25, -1.05, 0.0), toon("tower", "#1E2632"))
strip = plane("tower_led", 0.03, 0.34, (-1.25, -1.151, 0.23), emit("tled", "#E98AA8", 1.0), "y")
vt.mainframe(mb, ms, kb)
P.chair("chair", (-0.55, -0.45), facing="x", color="#E2574C")
# mic arm
cyl("mic_base", 0.06, 0.03, (-1.05, -0.95, 0.72), toon("micb", "#1E2632"), seg=8)
cyl("mic_pole", 0.015, 0.4, (-1.05, -0.95, 0.75), toon("micb", "#1E2632"), seg=6)
vt.sphere("mic", 0.06, (-1.0, -0.9, 1.17), toon("mic", "#566675"), seg=10, rings=6, scale=(1, 1, 1.5))

# ring light behind the host spot
ring_c = (-0.2, 1.15)
cyl("ring_base", 0.14, 0.04, (*ring_c, 0), toon("rb", "#1E2632"), seg=10)
cyl("ring_pole", 0.02, 1.25, (*ring_c, 0.04), toon("rb", "#1E2632"), seg=6)
import bpy, bmesh, math
bm = bmesh.new()
bmesh.ops.create_circle(bm, cap_ends=False, segments=24, radius=0.32)
me = bpy.data.meshes.new("ring")
bm.to_mesh(me)
ring = bpy.data.objects.new("ring_light", me)
vt.STATE["noline"].objects.link(ring)
ring.location = (ring_c[0], ring_c[1], 1.55)
ring.rotation_euler = (math.radians(90), 0, math.radians(-30))
mod = ring.modifiers.new("skin", "SKIN")
for v in me.skin_vertices[0].data:
    v.radius = (0.035, 0.035)
ring.data.materials.append(emit("ringglow", "#F4F1E9", 1.0))
vt.anchor_point("ring", (ring_c[0], ring_c[1], 1.55))

# camera on tripod pointing at the host spot / desk
g, camb = P.tripod_camera("cam", (0.95, -0.25), h=1.45, yaw=165)
vt.anchor_point("rec_dot", g.matrix_world @ vt.Vector((-0.05, 0, 0.36)))

# warm practicals
P.tall_plant("plant", (1.35, 1.35), 1.0)
P.plant("plant2", (-1.55, 1.45), 0.8)
vt.point_light("key_warm", (0.6, -0.8, 2.2), "#F2C06B", energy=80, radius=0.4)
vt.point_light("screen_spill", (-0.35, 1.2, 1.4), "#72C6BD", energy=40, radius=0.5)

# cable from camera to desk
box("crate", (0.5, 0.4, 0.34), (1.2, 0.75, 0), toon("crate", "#F2C06B"))
vt.finish("tommyyipxyz")
