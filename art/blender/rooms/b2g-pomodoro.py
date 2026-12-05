"""B2G Pomodoro — a focus studio pavilion: easel with a painted landscape, a big
stopwatch clock, desk with a laptop showing the timer, plants, kiosk (mainframe)."""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import vt_scene as vt
import vt_props as P
import vt_pavilion as V
from vt_scene import box, cyl, plane, toon, emit, sphere, poly_prism

BRAND = "#E8604C"
vt.begin(floor_style="oak")
V.shell(BRAND, left_wall="#FDE7D9")
cv = P.easel("easel", (-1.1, 0.7), facing="x", canvas_w=1.0, canvas_h=0.72, wood="#C9A27A", canvas="#F4F1E9")
vt.anchor_quad("painting", cv)
# big stopwatch on the brand wall
gold = toon("gold", "#E8B44E", kind="metal")
d, q = P.disc_face("clock", (0.55, 1.82, 1.1), 0.5, "y", toon("clockface", "#FBF8F1"))
cyl("clock_rim", 0.55, 0.06, (0.55, 1.87, 1.1), gold, seg=40, rot=(90, 0, 0))
cyl("clock_crown", 0.06, 0.12, (0.55, 1.84, 1.6), gold, seg=12)
cyl("clock_ring", 0.1, 0.03, (0.55, 1.84, 1.75), gold, seg=16, rot=(90, 0, 0))
vt.anchor_quad("clock", q, mask_obj=d)
# desk + laptop (timer)
P.desk("desk", (-1.4, -0.9), w=1.1, d=0.6, facing="x", top="#F4F2EE", leg="#C9CED6")
base, scr, lid = P.laptop("laptop", (-1.4, -0.9), 0.72, facing="x", body="#C9CED6")
vt.anchor_quad("laptop", scr)
P.chair("chair", (-0.85, -0.9), facing="x", color=BRAND)
P.tall_plant("plantA", (1.45, 1.4), 1.0)
P.plant("plantB", (-1.55, -1.6), 0.8)
P.rug("rug", (0.1, -0.2), 1.6, 1.4, "#FDE7D9")
V.kiosk((1.4, -1.2), facing="x", accent=BRAND)
V.person("painter", (-0.55, 0.55), color="#3B4352", rot=170)
P.shelf_unit("shelfL", (-1.78, -0.6), w=0.9, h=1.6, facing="x", items=["#E8604C", "#FDE7D9", "#7FB069", "#F2C06B"])
V.frame_art("artL", "left", 1.0, 1.2, 0.8, 0.6, ["#BFE0F2", "#7FB069", "#5E9A4E"])
vt.finish("b2g-pomodoro")
