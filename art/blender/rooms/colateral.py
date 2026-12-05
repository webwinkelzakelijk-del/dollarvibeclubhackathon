"""CoLateral — a maker studio pavilion: workbench with two monitors, a camera on a
stand, a pegboard, a shared-canvas wall screen with cards, kiosk (mainframe)."""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import vt_scene as vt
import vt_props as P
import vt_pavilion as V
from vt_scene import box, cyl, plane, toon, emit, sphere, poly_prism

BRAND = "#72C6BD"
vt.begin(floor_style="concrete")
V.shell(BRAND, left_wall="#2B313B")
# pegboard with tools on the left wall
box("peg", (0.04, 1.4, 0.8), (-1.84, -0.55, 1.05), toon("peg", "#C9A27A"))
for i in range(6):
    c = ["#F2C06B", "#72C6BD", "#E2574C", "#F4F1E9", "#3A4250", "#F2C06B"][i]
    box(f"tool{i}", (0.03, 0.06, 0.28 - (i % 3) * 0.05), (-1.8, -1.1 + i * 0.22, 1.25 + (i % 2) * 0.25), toon(f"tool{c}", c))
# workbench + two monitors
P.desk("bench", (-1.4, -0.55), w=1.5, d=0.66, facing="x", top="#B58A5E", leg="#2B313B")
b1, s1 = P.monitor("monA", (-1.55, -0.85), 0.72, w=0.5, h=0.32, facing="x", screen="#123E3A")
b2, s2 = P.monitor("monB", (-1.55, -0.25), 0.72, w=0.5, h=0.32, facing="x", screen="#123E3A")
vt.anchor_quad("monA", s1)
vt.anchor_quad("monB", s2)
box("parts_box", (0.25, 0.3, 0.12), (-1.25, -1.15, 0.72), toon("parts", "#F2C06B"))
P.stool("stool", (-0.75, -0.55), color="#F2C06B")
# camera on a stand (filming the bench)
g, camb = P.tripod_camera("cam", (0.6, -0.2), h=1.3, yaw=190)
vt.anchor_point("live_dot", g.matrix_world @ vt.Vector((-0.05, 0, 0.36)))
V.wall_screen("canvas", "right", -0.35, 0.6, 1.6, 0.85, color="#F4F2EE", frame="#2B313B")
V.kiosk((1.4, -1.2), facing="x", accent=BRAND)
V.person("nic", (-0.35, 0.35), color="#2B313B", rot=200)
V.planter("planter", (1.45, 1.45), 1.0)
vt.finish("colateral")
