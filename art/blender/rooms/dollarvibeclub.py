"""DollarVibeClub — a community lounge pavilion: sofas around a coffee table, a small
stage, string lights, a community board screen, kiosk (mainframe)."""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import vt_scene as vt
import vt_props as P
import vt_pavilion as V
from vt_scene import box, cyl, plane, toon, emit, sphere, poly_prism

BRAND = "#F2C06B"
vt.begin(floor_style="oak")
V.shell(BRAND, left_wall="#1C2430")
# small stage in the back corner
box("stage", (1.5, 1.3, 0.22), (-1.1, 1.2, 0), toon("stage", "#2A3240"))
box("stage_edge", (1.5, 0.03, 0.05), (-1.1, 0.54, 0.2), emit("stage_led", "#FFD98A", 2.0))
cyl("mic_stand", 0.012, 1.1, (-1.0, 1.0, 0.22), toon("micm", "#2A2E36", kind="metal"), seg=6)
sphere("mic", 0.05, (-1.0, 1.0, 1.34), toon("micb", "#2A2E36"), seg=10, rings=6)
# sofas + coffee table
sofa = toon("sofa", "#F4F1E9", kind="soft")
box("sofa1", (0.5, 1.3, 0.35), (-1.45, -0.55, 0), sofa)
box("sofa1_b", (0.15, 1.3, 0.38), (-1.68, -0.55, 0.35), sofa)
box("sofa2", (1.2, 0.5, 0.35), (0.2, -1.45, 0), sofa)
cyl("ctable", 0.35, 0.36, (-0.35, -0.6, 0), toon("ctable", "#B58A5E"), seg=24)
for i, c in enumerate(("#F2C06B", "#72C6BD")):
    cyl(f"cup{i}", 0.04, 0.08, (-0.45 + i * 0.2, -0.55, 0.36), toon(f"cup{c}", c), seg=10)
# string-light posts (lights drawn by the overlay)
pm = toon("post", "#2A2E36", kind="metal")
posts = [(-1.75, -1.75), (1.84, 1.84), (1.75, -1.75)]
for i, (x, y) in enumerate(posts):
    if i != 1:  # the right corner hooks onto the wall top (no post in front of the sign)
        cyl(f"lpost{i}", 0.03, 2.05, (x, y, 0), pm, seg=8)
    vt.anchor_point(f"post{i}", (x, y, 2.05))
vt.anchor_point("corner", (-1.85, 1.85, 2.2))
V.wall_screen("board", "right", 0.65, 0.7, 1.1, 0.7, color="#1C2430", frame="#2A2E36")
V.kiosk((1.4, -1.2), facing="x", accent="#10151D")
V.person("p1", (0.55, -0.6), color="#3B4352", rot=200)
V.person("p2", (0.95, -0.35), color="#F2C06B", rot=230)
V.person("speaker", (-1.25, 1.25), color="#1C2430", rot=300, h=1.3)
V.planter("planter", (1.45, 0.9), 0.9)
V.frame_art("artL", "left", -0.6, 1.0, 0.9, 0.6, ["#F2C06B", "#72C6BD", "#E98AA8", "#F4F1E9"], frame="#F2C06B")
vt.finish("dollarvibeclub")
