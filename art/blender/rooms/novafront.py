"""NovaFront — a design studio pavilion: portfolio easel, design desk with a large
display, booking calendar wall screen, lounge chair, kiosk (mainframe)."""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import vt_scene as vt
import vt_props as P
import vt_pavilion as V
from vt_scene import box, cyl, plane, toon, emit, sphere, poly_prism

BRAND = "#7C5CFF"
vt.begin(floor_style="oak")
V.shell(BRAND, left_wall="#F5F3FF")
cv = P.easel("easel", (-0.9, 0.9), facing="x", canvas_w=0.8, canvas_h=0.6, wood="#C9A27A", canvas="#F4F1E9")
vt.anchor_quad("portfolio", cv)
P.desk("desk", (-1.4, -0.75), w=1.3, d=0.66, facing="x", top="#F4F2EE", leg="#C9CED6")
b, s = P.monitor("imac", (-1.55, -0.65), 0.72, w=0.78, h=0.46, facing="x", screen="#2A2156")
vt.anchor_quad("display", s)
P.chair("chair", (-0.85, -0.7), facing="x", color="#F4F2EE")
# portfolio prints on the left wall
for i, (y, z, c) in enumerate(((-0.2, 1.5, "#E98AA8"), (0.35, 1.6, "#F2C06B"), (0.9, 1.45, "#72C6BD"))):
    box(f"print{i}", (0.03, 0.42, 0.32), (-1.84, y, z), toon(f"print{i}", c))
V.wall_screen("calendar", "right", -0.4, 0.62, 1.45, 0.82, color="#F5F3FF", frame="#2A2156")
# lounge chair + side table
box("lounge_seat", (0.6, 0.6, 0.3), (0.85, 0.75, 0.0), toon("lounge", "#2A2156", kind="soft"))
box("lounge_back", (0.6, 0.14, 0.45), (0.85, 1.0, 0.3), toon("lounge", "#2A2156", kind="soft"))
cyl("side_table", 0.18, 0.5, (0.3, 1.2, 0), toon("side", "#F4F2EE"), seg=16)
V.kiosk((1.4, -1.2), facing="x", accent=BRAND)
V.person("designer", (-0.35, 0.1), color="#7C5CFF", rot=210)
V.planter("planter", (1.5, 1.5), 0.9)
vt.finish("novafront")
