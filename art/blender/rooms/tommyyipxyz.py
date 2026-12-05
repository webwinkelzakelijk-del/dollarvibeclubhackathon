"""tommyyipxyz — livestream studio: big screen with a play button, ON AIR neon box,
camera on a tripod, ring light, desk with a computer (mainframe), shelves, plants."""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import bpy, bmesh
import vt_scene as vt
import vt_props as P
from vt_scene import box, cyl, plane, toon, emit, sphere

vt.begin(floor_style="planks")
P.room_shell("brick", h=2.15)
P.rug("rug", (0.15, -0.1), 2.3, 2.1, "#B8433A")

# big screen on the right back wall
box("screen_frame", (2.3, 0.08, 1.4), (-0.45, 1.76, 0.62), toon("frame", "#1B2029"))
scr = plane("big_screen", 2.16, 1.26, (-0.45, 1.715, 0.62 + 0.7), emit("bigscr", "#2B3F86", 1.0), "y")
vt.anchor_quad("big_screen", scr)
# track lights above it
box("track", (2.2, 0.08, 0.06), (-0.45, 1.7, 2.02), toon("track", "#2B2F38", kind="metal"))
for i, x in enumerate((-1.25, -0.45, 0.35)):
    cyl(f"spot{i}", 0.08, 0.16, (x, 1.6, 1.86), toon("spotm", "#2B2F38", kind="metal"), seg=10, rot=(-35, 0, 0))
    vt.anchor_point(f"spot{i}", (x, 1.52, 1.86))

# ON AIR neon box on the left back wall
box("onair_box", (0.1, 1.0, 0.4), (-1.78, 0.2, 1.45), toon("onair_case", "#1B2029"))
onair = plane("onair_face", 0.92, 0.32, (-1.725, 0.2, 1.65), emit("onair", "#7A1F24", 1.0), "x")
vt.anchor_quad("onair", onair)

# shelf + plants on the walls
P.shelf_unit("shelfR", (1.3, 1.78), w=0.9, h=1.45, facing="y")
P.plant("shelfplant", (1.15, 1.75), 0.45, pot="#E9E2D0", leaf="#7FAF4E")
for o in bpy.data.objects:
    if o.name.startswith("shelfplant"):
        o.location.z += 1.49

# desk + computer (mainframe) against the left wall, screen facing +X
P.desk("desk", (-1.4, -0.75), w=1.35, d=0.62, facing="x", top="#9A6B47")
mb, ms = P.monitor("pc", (-1.55, -0.62), 0.72, w=0.64, h=0.42, facing="x", screen="#3FD8C8")
vt.anchor_quad("pc_screen", ms)
kb = box("keyboard", (0.18, 0.46, 0.025), (-1.25, -0.62, 0.72), toon("kb", "#2B3442"))
tower = box("pc_tower", (0.42, 0.22, 0.5), (-1.45, -1.25, 0.72), toon("tower", "#1E2632"))
strip = plane("tower_led", 0.03, 0.38, (-1.45, -1.361, 0.97), emit("tled", "#72C6BD", 2.0), "y")
mug = cyl("mug", 0.05, 0.1, (-1.3, -0.15, 0.72), toon("mug", "#F4F1E9"), seg=12)
vt.mainframe(mb, ms, kb)
P.chair("chair", (-0.75, -0.65), facing="x", color="#C0392B")
cyl("mic_pole", 0.015, 0.45, (-1.6, -0.2, 0.72), toon("mic", "#2B2F38", kind="metal"), seg=6)
sphere("mic", 0.06, (-1.55, -0.25, 1.2), toon("micb", "#3A3F48"), seg=10, rings=6, scale=(1, 1, 1.5))

# ring light
ring_c = (-0.05, 0.95)
cyl("ring_base", 0.16, 0.04, (*ring_c, 0), toon("rb", "#1E2632"), seg=10)
cyl("ring_pole", 0.02, 1.2, (*ring_c, 0.04), toon("rb", "#1E2632"), seg=6)
bm = bmesh.new()
bmesh.ops.create_circle(bm, cap_ends=False, segments=28, radius=0.3)
me = bpy.data.meshes.new("ring")
bm.to_mesh(me)
ring = bpy.data.objects.new("ring_light", me)
vt.STATE["noline"].objects.link(ring)
ring.location = (ring_c[0], ring_c[1], 1.5)
ring.rotation_euler = (math.radians(90), 0, math.radians(25))
ring.modifiers.new("skin", "SKIN")
for v in me.skin_vertices[0].data:
    v.radius = (0.035, 0.035)
ring.modifiers.new("sub", "SUBSURF").levels = 1
ring.data.materials.append(emit("ringglow", "#FFE2B0", 2.5))
vt.anchor_point("ring", (ring_c[0], ring_c[1], 1.5))

# camera on tripod aimed at the chair
g, camb = P.tripod_camera("cam", (0.95, -0.35), h=1.4, yaw=172)
vt.anchor_point("rec_dot", g.matrix_world @ vt.Vector((-0.05, 0, 0.36)))

# plants, lantern crate, guitar-ish accent
P.tall_plant("plant", (1.5, 1.2), 1.0)
P.plant("plant2", (-1.55, 1.5), 0.85)
P.plant("plant3", (1.45, -1.3), 0.75)
box("crate", (0.5, 0.42, 0.3), (0.9, -1.35, 0), toon("crate", "#8A6347"))
P.lantern("lantern", (0.9, -1.35), z=0.3)
vt.anchor_point("lantern", (0.9, -1.35, 0.46))

vt.point_light("key_warm", (0.6, -0.8, 2.2), "#FFC98A", energy=90, radius=0.5)
vt.point_light("screen_spill", (-0.45, 1.25, 1.3), "#6C7CFF", energy=50, radius=0.6)
vt.point_light("onair_spill", (-1.4, 0.2, 1.65), "#FF4A4A", energy=35, radius=0.3)
vt.finish("tommyyipxyz")
