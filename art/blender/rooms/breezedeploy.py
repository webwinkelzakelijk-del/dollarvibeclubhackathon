"""breezedeploy — a dev office pavilion: dev desks, a "Deploy faster." wall screen,
a rocket model on a launch plinth, a chat terminal, kiosk (mainframe)."""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import vt_scene as vt
import vt_props as P
import vt_pavilion as V
from vt_scene import box, cyl, plane, toon, emit, sphere, poly_prism

BRAND = "#38A3F1"
vt.begin(floor_style="concrete")
V.shell(BRAND, left_wall="#F1EEE8")
for i, y in enumerate((-0.95, 0.45)):
    P.desk(f"desk{i}", (-1.45, y), w=1.15, d=0.6, facing="x", top="#F4F2EE", leg="#C9CED6")
    b, s = P.monitor(f"mon{i}", (-1.6, y), 0.72, w=0.56, h=0.34, facing="x", screen="#163A5C")
    vt.anchor_quad(f"mon{i}", s)
    P.chair(f"chair{i}", (-0.9, y), facing="x", color="#2A3442")
V.wall_screen("wall", "right", -0.55, 0.6, 1.5, 0.85, color="#0F2A44")
# rocket model on a launch plinth
cyl("pad", 0.42, 0.14, (0.75, 0.6, 0), toon("pad", "#E9E5DD"), seg=24)
cyl("pad_ring", 0.44, 0.03, (0.75, 0.6, 0.14), toon("pad_ring", BRAND), seg=24)
white = toon("rocket", "#F4F2EE")
cyl("body", 0.15, 0.75, (0.75, 0.6, 0.36), white, seg=18)
cyl("nose", 0.15, 0.32, (0.75, 0.6, 1.11), toon("nose", BRAND), seg=18, r2=0.0)
cyl("nozzle", 0.09, 0.12, (0.75, 0.6, 0.24), toon("nozzle", "#3A4250", kind="metal"), seg=12, r2=0.12)
for k in range(3):
    a = math.radians(30 + k * 120)
    fin = poly_prism(f"fin{k}", [(0, 0), (0.22, -0.05), (0.22, 0.12), (0, 0.32)], 0.03, (0, 0, 0), toon("fin", BRAND), axis="y")
    fin.location = (0.75 + math.cos(a) * 0.13, 0.6 + math.sin(a) * 0.13, 0.36)
    fin.rotation_euler = (0, 0, a)
cyl("window", 0.06, 0.02, (0.75 + 0.15, 0.6, 0.85), emit("porthole", "#9ED8FF", 1.5), seg=14, rot=(0, 90, 0))
vt.anchor_point("exhaust", (0.75, 0.6, 0.2))
V.kiosk((1.4, -1.2), facing="x", accent=BRAND)
V.planter("planter", (1.45, 1.45), 1.0)
V.person("dev", (-0.35, -0.2), color="#2A3442", rot=180)
V.person("visitor", (0.6, -1.3), color="#38A3F1", rot=110)
V.frame_art("artL", "left", -0.25, 1.35, 0.9, 0.55, ["#38A3F1", "#9ED8FF", "#F4F2EE", "#1E3A5F"])
P.rug("rug", (-1.0, -0.25), 1.3, 2.4, "#D7E9F8")
V.wall_clock("clk", "left", 1.1, 1.6)
vt.finish("breezedeploy")
