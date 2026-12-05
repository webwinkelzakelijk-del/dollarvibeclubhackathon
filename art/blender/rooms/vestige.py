"""vestige — a small classical temple/library corner: columns carrying a beam,
scroll shelves, an old horn speaker for the audio stories, a lectern-terminal
(mainframe) and an open book on a reading stand."""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import vt_scene as vt
import vt_props as P
from vt_scene import box, cyl, plane, toon, emit, sphere

vt.begin(floor_style="stone")
P.room_shell("stone", h=1.0, right=False, left_len=2.2)

marble = toon("marble", "#E6DFCF", shade=0.62)
marble_d = toon("marble_d", "#CFC6B0", shade=0.62)
gold = toon("gold", "#F2C06B")


def column(n, x, y, h=2.35):
    box(f"{n}_plinth", (0.5, 0.5, 0.12), (x, y, 0), marble_d)
    cyl(f"{n}_base", 0.2, 0.08, (x, y, 0.12), marble, seg=16)
    cyl(f"{n}_shaft", 0.16, h - 0.42, (x, y, 0.2), marble, seg=12, r2=0.14, smooth=False)
    cyl(f"{n}_neck", 0.19, 0.06, (x, y, h - 0.22), marble, seg=16)
    box(f"{n}_cap", (0.46, 0.46, 0.16), (x, y, h - 0.16), marble_d)


# colonnade along the back-right edge with an architrave beam
column("colA", -1.55, 1.55)
column("colB", 0.25, 1.55)
column("colC", -1.55, -0.25)
box("beamR", (2.3, 0.42, 0.22), (-0.65, 1.55, 2.35), marble)
box("beamL", (0.42, 2.22, 0.22), (-1.55, 0.65, 2.35), marble)
box("frieze", (2.3, 0.05, 0.1), (-0.65, 1.33, 2.42), gold)
# broken column stump (ruin feel)
box("stump_plinth", (0.5, 0.5, 0.12), (1.45, 1.45, 0), marble_d)
cyl("stump", 0.16, 0.7, (1.45, 1.45, 0.12), marble, seg=12, smooth=False)
cyl("stump_top", 0.16, 0.12, (1.48, 1.42, 0.82), marble, seg=12, rot=(14, -10, 0), smooth=False)

# scroll shelves between the left columns
wood = toon("wood", "#6E4A33")
for i, z in enumerate((0.0, 0.5, 1.0, 1.5)):
    box(f"shelf{i}", (0.42, 1.3, 0.05), (-1.62, 0.65, z), wood)
for s in (-1, 1):
    box(f"shelf_side{s}", (0.42, 0.05, 1.55), (-1.62, 0.65 + s * 0.63, 0), wood)
paper = toon("paper", "#EADCB8", shade=0.65)
k = 0
for row, z in enumerate((0.05, 0.55, 1.05)):
    for j in range(5):
        if (row * 5 + j) % 4 == 3:
            continue
        yy = 0.65 - 0.48 + j * 0.24
        cyl(f"scroll{k}", 0.06, 0.38, (-1.82, yy, z + 0.07 + (j % 2) * 0.1), paper, seg=8, rot=(0, 90, 0))
        cyl(f"scroll_tie{k}", 0.065, 0.04, (-1.66, yy, z + 0.07 + (j % 2) * 0.1), toon("tie", "#E2574C"), seg=8, rot=(0, 90, 0))
        k += 1

# lectern terminal (mainframe) facing +X
lect = toon("lect", "#5A3E2B")
box("lect_foot", (0.5, 0.5, 0.06), (-0.55, -0.55, 0), lect)
box("lect_post", (0.18, 0.3, 0.9), (-0.6, -0.55, 0.06), lect)
top = box("lect_top", (0.62, 0.78, 0.06), (0, 0, 0), lect)
top.location = (-0.58, -0.55, 0.96)
top.rotation_euler = (0, math.radians(32), 0)
scr = plane("lect_screen", 0.66, 0.5, (0, 0, 0), emit("lect_scr", "#2F6E6A", 1.0), "z")
scr.parent = top
scr.location = (0, 0, 0.065)
scr.rotation_euler = (0, 0, math.radians(90))
vt.mainframe(top, scr)
# brass edge + glow
box("lect_lip", (0.05, 0.8, 0.05), (-0.31, -0.55, 0.8), gold)

# reading stand with an open book
box("stand", (0.36, 0.36, 0.75), (0.7, -0.95, 0), marble_d)
box("stand_top", (0.46, 0.46, 0.06), (0.7, -0.95, 0.75), marble)
book_c = toon("book_cover", "#7A2E2E")
box("book_cover", (0.36, 0.5, 0.03), (0.7, -0.95, 0.81), book_c)
pl = box("pageL", (0.3, 0.21, 0.035), (0.7, -1.06, 0.84), paper)
pr = box("pageR", (0.3, 0.21, 0.035), (0.7, -0.84, 0.84), paper)
vt.anchor_point("book_spine", (0.7, -0.95, 0.875))
vt.anchor_point("book_right", (0.7, -0.74, 0.875))
vt.anchor_point("book_rtop", (0.55, -0.84, 0.875))
vt.anchor_point("book_rbot", (0.85, -0.84, 0.875))

# horn speaker (audio stories)
cyl("spk_base", 0.26, 0.5, (1.2, 0.45, 0), toon("spk_box", "#5A3E2B"), seg=4, r2=0.22, smooth=False).rotation_euler = (0, 0, math.radians(45))
cyl("spk_neck", 0.04, 0.35, (1.2, 0.45, 0.5), gold, seg=8)
horn = cyl("spk_horn", 0.05, 0.55, (1.2, 0.45, 0.8), gold, seg=16, r2=0.32)
horn.rotation_euler = (math.radians(-65), 0, math.radians(-35))
vt.anchor_point("horn", (1.2 + 0.28, 0.45 - 0.2, 1.17))

# laurel plant + rug
P.plant("plant", (1.5, -0.2), 0.9, pot="#CFC6B0", leaf="#7FA36A")
P.rug("rug", (0.0, -0.3), 2.2, 1.6, "#6B2F3A")

# warm oil-lamp light + dust beam anchors
cyl("lamp_stand", 0.04, 1.4, (0.6, 1.0, 0), gold, seg=8)
lamp = sphere("lamp_flame", 0.09, (0.6, 1.0, 1.5), emit("flame", "#FFD27A", 1.0), seg=10, rings=6, scale=(1, 1, 1.4))
cyl("lamp_bowl", 0.14, 0.08, (0.6, 1.0, 1.4), gold, seg=12, r2=0.18)
vt.point_light("oil_lamp", (0.6, 1.0, 1.6), "#FFC070", energy=70, radius=0.2)
vt.point_light("screen_spill", (-0.2, -0.55, 1.4), "#72C6BD", energy=25, radius=0.3)
vt.anchor_point("flame", (0.6, 1.0, 1.52))
vt.anchor_point("beam_top", (-0.65, 0.9, 2.3))
vt.anchor_point("beam_floor", (0.4, -0.4, 0.0))

# the lectern screen gets its overlay through a quad anchor
vt.anchor_quad("lect_screen", scr)
vt.finish("vestige")
