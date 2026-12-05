"""Hey Quad — a reception pavilion: curved reception desk with a retro phone, an AI
receptionist wall screen, waiting chairs, kiosk (mainframe)."""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import vt_scene as vt
import vt_props as P
import vt_pavilion as V
from vt_scene import box, cyl, plane, toon, emit, sphere, poly_prism

BRAND = "#F97316"
vt.begin(floor_style="concrete")
V.shell(BRAND, left_wall="#FFF7ED")
white = toon("desk_white", "#F7F5F1")
# L-shaped reception counter
box("counter_a", (0.55, 1.6, 0.95), (-0.55, 0.35, 0), white)
box("counter_b", (1.3, 0.55, 0.95), (0.05, -0.17, 0), white)
box("counter_top_a", (0.62, 1.66, 0.05), (-0.55, 0.35, 0.95), toon("ctop", "#E5E1D8"))
box("counter_top_b", (1.36, 0.62, 0.05), (0.05, -0.17, 0.95), toon("ctop", "#E5E1D8"))
box("counter_stripe", (0.02, 1.6, 0.08), (-0.27, 0.35, 0.55), emit("stripe", BRAND, 1.5))
box("counter_stripe2", (1.3, 0.02, 0.08), (0.05, -0.44, 0.55), emit("stripe", BRAND, 1.5))
# retro phone
red = toon("phone", "#C0392B")
box("phone_base", (0.24, 0.3, 0.1), (-0.45, 0.2, 1.0), red)
handset = box("handset", (0.08, 0.36, 0.06), (-0.45, 0.2, 1.1), red)
vt.anchor_point("phone", (-0.45, 0.2, 1.17))
b, s = P.monitor("desk_mon", (-0.6, 0.75), 1.0, w=0.46, h=0.3, facing="x", screen="#3B2A1A")
vt.anchor_quad("desk_mon", s)
V.wall_screen("ai", "right", -0.4, 0.75, 1.2, 0.72, color="#1E1A16")
# waiting chairs along the left wall
for i, y in enumerate((-1.3, -0.75)):
    box(f"wait{i}", (0.45, 0.45, 0.42), (-1.55, y, 0), toon("wait", BRAND, kind="soft"))
    box(f"wait_b{i}", (0.1, 0.45, 0.4), (-1.75, y, 0.42), toon("wait", BRAND, kind="soft"))
V.kiosk((1.4, -1.2), facing="x", accent=BRAND)
V.person("guest", (0.65, -0.85), color="#3B4352", rot=150)
V.planter("planter", (1.45, 1.45), 1.0)
V.planter("planter2", (-1.5, 1.5), 0.8)
V.frame_art("artL", "left", -0.3, 1.25, 1.1, 0.6, ["#F97316", "#FDBA74", "#FFF7ED", "#7C2D12"])
V.wall_clock("clk", "left", 0.75, 1.75)
P.rug("rug", (-1.3, -1.0), 1.0, 1.0, "#FDBA74")
vt.finish("hey-quad")
