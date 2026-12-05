"""Vestige — a museum/library pavilion: columns, bookshelves, a scroll in a glass
vitrine, a horn speaker for the audio stories, an open book on a reading stand."""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import vt_scene as vt
import vt_props as P
import vt_pavilion as V
from vt_scene import box, cyl, plane, toon, emit, sphere, poly_prism

BRAND = "#8C6A43"
vt.begin(floor_style="stone")
V.shell(BRAND, left_wall="#E9DCC3")
marble = toon("marble", "#EFE9DD", kind="stone")
marble_d = toon("marble_d", "#D8CFBE", kind="stone")
for i, (x, y) in enumerate(((-1.45, 1.45), (0.95, 1.45))):
    box(f"col{i}_pl", (0.42, 0.42, 0.1), (x, y, 0), marble_d)
    cyl(f"col{i}", 0.14, 1.95, (x, y, 0.1), marble, seg=14, r2=0.12, smooth=False)
    box(f"col{i}_cap", (0.4, 0.4, 0.12), (x, y, 2.05), marble_d)
P.bookshelf("shelfA", (-1.7, -0.25), w=1.3, h=1.7, d=0.32, facing="x", wood="#6E4A33",
            books=["#8C6A43", "#E9DCC3", "#7A2E2E", "#3F5E7A", "#C9A27A", "#2E4A3A"])
# vitrine with a scroll
box("vit_base", (0.6, 0.6, 0.8), (0.05, 0.35, 0), marble_d)
paper = toon("paper", "#EADCB8", kind="soft")
cyl("scroll", 0.06, 0.4, (-0.15, 0.35, 0.86), paper, seg=10, rot=(0, 90, 0))
cyl("scroll_tie", 0.065, 0.04, (0.03, 0.35, 0.86), toon("tie", "#7A2E2E"), seg=10, rot=(0, 90, 0))
V.glass_box("vitrine", (0.56, 0.56, 0.4), (0.05, 0.35, 0.8))
# reading stand + open book
box("stand", (0.34, 0.34, 0.8), (-0.6, -0.9, 0), marble_d)
box("book_cover", (0.34, 0.48, 0.03), (-0.6, -0.9, 0.8), toon("book_cover", "#7A2E2E"))
box("pageL", (0.3, 0.21, 0.03), (-0.6, -1.01, 0.83), paper)
box("pageR", (0.3, 0.21, 0.03), (-0.6, -0.79, 0.83), paper)
vt.anchor_point("book_spine", (-0.6, -0.9, 0.86))
vt.anchor_point("book_right", (-0.6, -0.69, 0.86))
vt.anchor_point("book_rtop", (-0.75, -0.79, 0.86))
vt.anchor_point("book_rbot", (-0.45, -0.79, 0.86))
# horn speaker (audio stories)
gold = toon("brass", "#C9A04E", kind="metal")
box("spk_box", (0.34, 0.34, 0.5), (0.95, 0.55, 0), toon("spk_box", "#6E4A33"))
cyl("spk_neck", 0.035, 0.3, (0.95, 0.55, 0.5), gold, seg=8)
horn = cyl("spk_horn", 0.04, 0.5, (0.95, 0.55, 0.75), gold, seg=18, r2=0.28)
horn.rotation_euler = (math.radians(-60), 0, math.radians(-40))
vt.anchor_point("horn", (1.27, 0.25, 1.05))
# wall plaque screen on the brand wall (audio story now playing)
V.wall_screen("story", "right", -0.25, 0.75, 0.9, 0.55, color="#2A2218")
vt.anchor_point("beam_top", (-0.2, 1.2, 2.2))
vt.anchor_point("beam_floor", (0.3, -0.6, 0.0))
V.kiosk((1.4, -1.2), facing="x", accent=BRAND)
V.person("visitor", (0.2, -0.6), color="#4A5466", rot=150)
V.planter("planter", (-1.45, -1.5), 0.9)
vt.finish("vestige")
