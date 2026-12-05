"""TOMMYYIPXYZ — a red livestream studio pavilion: big screen with a play button,
ON AIR lightbox, camera on a tripod, ring light, creator desk, kiosk (mainframe)."""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import bpy, bmesh
import vt_scene as vt
import vt_props as P
import vt_pavilion as V
from vt_scene import box, cyl, plane, toon, emit, sphere

BRAND = "#E5322D"
vt.begin(floor_style="oak")
V.shell(BRAND, left_wall="#2A2E36")
P.rug("rug", (0.1, -0.2), 2.2, 1.9, "#3A3F4A")

# big screen on the brand wall, under the sign
box("screen_frame", (2.0, 0.06, 1.12), (-0.35, 1.81, 0.42), toon("frame", "#15181E"))
scr = plane("big_screen", 1.9, 1.02, (-0.35, 1.775, 0.42 + 0.56), emit("bigscr", "#1E2230", 1.0), "y")
vt.anchor_quad("big_screen", scr)

# ON AIR lightbox on the dark left wall
box("onair_box", (0.08, 0.95, 0.34), (-1.84, 0.35, 1.55), toon("onair_case", "#15181E"))
onair = plane("onair_face", 0.88, 0.27, (-1.795, 0.35, 1.72), emit("onair", "#8A1E1E", 1.0), "x")
vt.anchor_quad("onair", onair)
P.shelf_unit("shelfL", (-1.78, -1.0), w=0.9, h=1.55, facing="x", items=["#E5322D", "#F4F1E9", "#2A2E36", "#F2C06B"])

# creator desk against the left wall
P.desk("desk", (-1.35, -0.35), w=1.3, d=0.62, facing="x", top="#F1EEE8", leg="#2A2E36")
mb, ms = P.monitor("pc", (-1.5, -0.25), 0.72, w=0.62, h=0.38, facing="x", screen="#3A4A7A")
vt.anchor_quad("pc_screen", ms)
box("keyboard", (0.16, 0.44, 0.02), (-1.2, -0.25, 0.72), toon("kb", "#2A2E36"))
sphere("mic", 0.055, (-1.45, -0.85, 0.86), toon("mic", "#2A2E36", kind="metal"), seg=10, rings=6, scale=(1, 1, 1.6))
cyl("mic_stand", 0.012, 0.12, (-1.45, -0.85, 0.72), toon("mic", "#2A2E36", kind="metal"), seg=6)
P.chair("chair", (-0.7, -0.3), facing="x", color="#2A2E36")

# ring light
ring_c = (0.25, 0.75)
cyl("ring_base", 0.15, 0.03, (*ring_c, 0), toon("rb", "#2A2E36"), seg=10)
cyl("ring_pole", 0.018, 1.15, (*ring_c, 0.03), toon("rb", "#2A2E36"), seg=6)
bm = bmesh.new()
bmesh.ops.create_circle(bm, cap_ends=False, segments=28, radius=0.27)
me = bpy.data.meshes.new("ring")
bm.to_mesh(me)
ring = bpy.data.objects.new("ring_light", me)
vt.STATE["noline"].objects.link(ring)
ring.location = (ring_c[0], ring_c[1], 1.42)
ring.rotation_euler = (math.radians(90), 0, math.radians(60))
ring.modifiers.new("skin", "SKIN")
for v in me.skin_vertices[0].data:
    v.radius = (0.03, 0.03)
ring.modifiers.new("sub", "SUBSURF").levels = 1
ring.data.materials.append(emit("ringglow", "#FFF1DC", 3.0))
vt.anchor_point("ring", (ring_c[0], ring_c[1], 1.42))

# camera on tripod aimed at the host
g, camb = P.tripod_camera("cam", (0.75, -0.55), h=1.35, yaw=178)
vt.anchor_point("rec_dot", g.matrix_world @ vt.Vector((-0.05, 0, 0.36)))

# softbox light
cyl("soft_pole", 0.02, 1.5, (1.3, 0.9, 0), toon("rb", "#2A2E36"), seg=6)
sb = box("softbox", (0.08, 0.5, 0.5), (1.3, 0.9, 1.35), emit("softbox", "#FFF4E2", 2.0), rot_z=-60)
vt.anchor_point("softbox", (1.3, 0.9, 1.6))

V.kiosk((1.4, -1.2), facing="x", accent=BRAND)
V.planter("planter", (1.45, 1.45), 1.0)
V.person("visitor", (0.55, -1.5), color="#3B4352", rot=120)
V.person("host", (-0.35, 0.25), color="#E5322D", rot=200)
vt.finish("tommyyipxyz")
