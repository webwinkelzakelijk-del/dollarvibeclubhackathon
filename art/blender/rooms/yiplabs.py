"""YipLabs.be — a web agency pavilion: desk with a laptop showing a "W" site,
wireframes pinned on a board, shelves, kiosk (mainframe)."""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import vt_scene as vt
import vt_props as P
import vt_pavilion as V
from vt_scene import box, cyl, plane, toon, emit, sphere, poly_prism

BRAND = "#2563EB"
vt.begin(floor_style="concrete")
V.shell(BRAND, left_wall="#DBEAFE")
board = P.board("wire", (-1.8, 0.3), 1.5, 0.95, 0.85, facing="x", frame="#F4F2EE", surface="#F7F8FB", legs=False)
vt.anchor_quad("wireframes", board)
P.desk("desk", (-0.6, -0.55), w=1.4, d=0.7, facing="x", top="#F4F2EE", leg="#3A4250")
base, scr, lid = P.laptop("laptop", (-0.62, -0.45), 0.72, facing="x", w=0.62, d=0.42, body="#C9CED6")
vt.anchor_quad("laptop", scr)
cyl("mug", 0.05, 0.11, (-0.45, -1.0, 0.72), toon("mug", BRAND), seg=12)
P.chair("chair", (0.0, -0.5), facing="x", color="#3A4250")
V.wall_screen("site", "right", -0.3, 0.6, 1.4, 0.8, color="#0F1E3D")
P.shelf_unit("shelf", (1.25, 1.8), w=0.9, h=1.4, facing="y", items=[BRAND, "#DBEAFE", "#F2C06B", "#3A4250"])
V.kiosk((1.4, -1.2), facing="x", accent=BRAND)
V.person("hunter", (0.35, -0.3), color="#2563EB", rot=200)
V.planter("planter", (-1.5, -1.5), 0.9)
vt.finish("yiplabs")
