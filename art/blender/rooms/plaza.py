"""Tribe Center — the 2x2 civic plaza (1024 canvas): a sleek white arch over a
reflecting pool, light paving, trees in white planters, benches, slim bollard lights,
a notice board and the "Tribe Center" sign. The plinth sides are NOT rendered here:
art/compose.mjs draws them as vectors (night glass / day slate) so they match the
room plinths exactly. Canvas 1024 x 1080: diamond unchanged, sides in y 1024..1080."""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import vt_scene as vt
import vt_props as P
import vt_pavilion as V
from vt_scene import box, cyl, plane, toon, emit, sphere, poly_prism, arch_pts

vt.begin(tiles=2, canvas_h=1080, floor_style="stone", floor_colors=("#ECE8E0", "#E4DFD6"))
white = toon("arch_white", "#F4F2EE", kind="prop")
stone = toon("curb", "#D9D3C8", kind="stone")

# reflecting pool
PX, PY = -0.1, 0.2
box("pool_curb", (3.4, 2.2, 0.16), (PX, PY, 0), stone)
water = box("pool_water", (3.1, 1.9, 0.02), (PX, PY, 0.16), toon("water", "#2C4A5E", kind="metal"))
box("pool_led_a", (3.12, 0.02, 0.02), (PX, PY - 0.96, 0.17), emit("pool_led", "#9FE3DC", 2.5))
box("pool_led_b", (0.02, 1.92, 0.02), (PX + 1.56, PY, 0.17), emit("pool_led", "#9FE3DC", 2.5))
for i, (dx, dy) in enumerate(((-1.0, -0.5), (0.9, 0.55), (0.0, -0.2))):
    vt.anchor_point(f"pool{i}", (PX + dx, PY + dy, 0.18))
vt.anchor_point("pool_c", (PX, PY, 0.18))

# the arch landmark spanning the pool
AX, AY = PX, PY + 0.25
arch = poly_prism("arch", arch_pts(3.9, 4.6, 0.36, 32), 0.34, (AX, AY, 0.0), white, axis="y")
glow_strip = poly_prism("arch_glow", arch_pts(3.2, 4.25, 0.05, 32), 0.37, (AX, AY, 0.0), emit("arch_glow", "#FFE7C2", 2.2), axis="y")
for sx in (-1, 1):
    box(f"arch_foot{sx}", (0.55, 0.5, 0.18), (AX + sx * 1.77, AY, 0), stone)
vt.anchor_point("arch_top", (AX, AY - 0.2, 4.6))
vt.anchor_point("arch_center", (AX, AY - 0.2, 2.6))
vt.anchor_point("arch_left", (AX - 1.77, AY - 0.2, 0.4))
vt.anchor_point("arch_right", (AX + 1.77, AY - 0.2, 0.4))
# no fountain any more: anchors kept for the overlay's water shimmer
vt.anchor_point("fountain_water", (PX, PY, 0.18))
vt.anchor_point("water_0", (PX + 0.9, PY, 0.18))


def planter_tree(n, x, y, s=1.0, w=1.0):
    box(f"{n}_box", (w * s, w * s, 0.42), (x, y, 0), toon("planter_w", "#F1EEE8"))
    box(f"{n}_soil", (w * s - 0.1, w * s - 0.1, 0.03), (x, y, 0.42), toon("hedge", "#5E8F4A", kind="foliage"))
    cyl(f"{n}_trunk", 0.06 * s, 0.75 * s, (x, y, 0.44), toon("trunk", "#6E4A33"), seg=8)
    la, lb = toon("leafA", "#6FA35A", kind="foliage"), toon("leafB", "#57894A", kind="foliage")
    sphere(f"{n}_c1", 0.55 * s, (x, y, 1.55 * s), la, seg=12, rings=8)
    sphere(f"{n}_c2", 0.38 * s, (x + 0.3 * s, y - 0.25 * s, 1.3 * s), lb, seg=10, rings=7)
    sphere(f"{n}_c3", 0.35 * s, (x - 0.3 * s, y + 0.25 * s, 1.95 * s), la, seg=10, rings=7)


planter_tree("tA", -3.0, 2.9)
planter_tree("tB", 2.9, 3.0)
planter_tree("tC", -3.0, -1.2, 0.9)
planter_tree("tD", 2.8, -0.9, 0.9)
# hedge planters along the back
for i, (x, y, sx, sy) in enumerate(((-0.1, 3.3, 2.6, 0.5), (-3.3, 0.9, 0.5, 2.2))):
    box(f"hedge_box{i}", (sx, sy, 0.38), (x, y, 0), toon("planter_w", "#F1EEE8"))
    box(f"hedge{i}", (sx - 0.08, sy - 0.08, 0.3), (x, y, 0.38), toon("hedge", "#5E8F4A", kind="foliage"))

# benches (white stone with oak seat)
for i, (x, y, f) in enumerate(((-1.9, -1.6, "y"), (1.6, -2.2, "y"), (2.2, 1.6, "x"))):
    P.bench(f"bench{i}", (x, y), w=1.2, facing=f, wood="#C9A27A")

# bollard lights
for i, (x, y) in enumerate(((-2.0, -0.6), (1.9, 0.4), (0.0, -2.4), (-1.4, -3.2), (3.2, -2.6), (-3.4, -3.0))):
    cyl(f"bol{i}", 0.08, 0.55, (x, y, 0), toon("bollard", "#2A2E36", kind="metal"), seg=12)
    cyl(f"bol_l{i}", 0.08, 0.06, (x, y, 0.5), emit("bol_glow", "#FFE3B8", 3.0), seg=12)
    vt.anchor_point(f"lamp{i}", (x, y, 0.55))

# Tribe Center sign: a low white monolith at the front
box("sign_base", (0.5, 2.4, 0.62), (2.0, -2.5, 0), white)
sign_face = plane("sign_face", 2.2, 0.44, (2.251, -2.5, 0.33), toon("sign_face", "#F4F2EE"), "x")
vt.anchor_quad("sign", sign_face)
# notice board (community)
nb = P.board("notice", (-3.2, -2.3), 1.1, 0.7, 0.55, facing="x", frame="#F1EEE8", surface="#1C2430")
vt.anchor_quad("notice", nb)

V.person("p1", (-0.9, -1.9), color="#3B4352", rot=40)
V.person("p2", (1.7, -1.55), color="#F2C06B", rot=200)
V.person("p3", (2.0, -1.35), color="#4E7FD1", rot=220)
V.person("p4", (-2.2, 1.7), color="#3B4352", rot=300)

vt.point_light("arch_light", (AX, AY - 0.8, 2.2), "#FFD9A8", energy=260, radius=1.2)
vt.finish("plaza")
