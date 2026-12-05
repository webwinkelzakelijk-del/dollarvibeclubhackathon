"""VITAL — a fitness pavilion: rubber floor, dumbbell rack, bench, water station,
heart-rate wall screen, kiosk (mainframe)."""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import vt_scene as vt
import vt_props as P
import vt_pavilion as V
from vt_scene import box, cyl, plane, toon, emit, sphere, poly_prism

BRAND = "#22C55E"
vt.begin(floor_style="mat")
V.shell(BRAND, left_wall="#EDEFF1", right_wall="#1C2430")
dark = toon("steel", "#2A3038", kind="metal")
rubber = toon("rubber", "#1C2026", kind="soft")
# dumbbell rack along the left wall
box("rack_l", (0.08, 0.08, 0.7), (-1.6, -1.2, 0), dark)
box("rack_r", (0.08, 0.08, 0.7), (-1.6, 0.6, 0), dark)
for z in (0.35, 0.7):
    box(f"rack_bar{z}", (0.4, 1.9, 0.04), (-1.6, -0.3, z), dark)
    for j in range(5):
        y = -1.05 + j * 0.37
        cyl(f"db{z}_{j}", 0.012, 0.3, (-1.75, y, z + 0.08), dark, seg=6, rot=(0, 90, 0))
        for e in (-1, 1):
            cyl(f"dbw{z}_{j}_{e}", 0.06 + 0.01 * j, 0.06, (-1.6 + e * 0.12 - 0.03, y, z + 0.08), rubber, seg=12, rot=(0, 90, 0))
# bench
box("bench", (1.1, 0.32, 0.08), (0.2, -0.2, 0.42), toon("bench", BRAND))
for x in (-0.25, 0.65):
    box(f"bench_leg{x}", (0.06, 0.28, 0.42), (x, -0.2, 0), dark)
# yoga mat + kettlebells
P.rug("yoga", (0.55, 0.9), 0.6, 1.4, BRAND)
for i, x in enumerate((-0.2, 0.05)):
    sphere(f"kb{i}", 0.12, (x, -1.2, 0.12), rubber, seg=12, rings=8)
# water station: table + bottle + glass (ripple)
box("wtable", (0.5, 0.5, 0.75), (1.2, 0.9, 0), toon("wtable", "#F4F2EE"))
cyl("bottle", 0.08, 0.32, (1.1, 0.95, 0.75), V.toon("bottle", "#9ED8FF"), seg=14)
cyl("bottle_cap", 0.05, 0.05, (1.1, 0.95, 1.07), toon("cap", BRAND), seg=12)
cyl("glass", 0.07, 0.14, (1.32, 0.8, 0.75), toon("glassm", "#DDEFF7"), seg=14)
cyl("water", 0.06, 0.01, (1.32, 0.8, 0.86), emit("water", "#7FD6E8", 1.0), seg=14)
vt.anchor_point("water", (1.32, 0.8, 0.875))
V.wall_screen("hr", "right", -0.6, 0.6, 1.3, 0.75, color="#0E1A14")
V.kiosk((1.4, -1.2), facing="x", accent=BRAND)
V.person("athlete", (0.75, -0.75), color="#22C55E", rot=160)
V.planter("planter", (1.45, 1.5), 0.9)
V.frame_art("mirror", "left", 1.0, 0.25, 1.0, 1.7, ["#CFE3EA"], frame="#2A3038")
box("towel_rack", (0.04, 0.6, 0.04), (-1.8, -0.2, 1.3), toon("steel2", "#2A3038", kind="metal"))
box("towel", (0.03, 0.22, 0.4), (-1.78, -0.35, 0.95), toon("towel", "#22C55E", kind="soft"))
box("towel2", (0.03, 0.22, 0.4), (-1.78, -0.05, 0.95), toon("towel2", "#F4F2EE", kind="soft"))
vt.finish("vital")
