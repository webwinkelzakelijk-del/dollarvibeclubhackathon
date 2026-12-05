"""Tribe Center — the 2x2 plaza (1024 canvas). Golden arch landmark over a fountain,
stone pavers, lamps, benches, trees in grass planters, a notice board and the
"Tribe Center" sign. Unlike rooms, the plaza draws its OWN slab sides, so the
canvas is 1024 x 1080 (diamond unchanged: top (512,512) ... bottom (512,1024);
the slab body fills y 1024..1080 under the two front edges)."""
import os, sys, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import vt_scene as vt
import vt_props as P
import world_slabs_lib as W
from vt_scene import box, cyl, plane, toon, emit, sphere, poly_prism, arch_pts

vt.begin(tiles=2, canvas_h=1080)
W.build_slab(2, size=8.0)

gold = toon("gold_arch", "#F2C06B", kind="metal")
stone = toon("stone_trim", "#C9BFAE", kind="stone")
stone_d = toon("stone_dark", "#B3A893", kind="stone")

# --- paving accents: a darker ring around the fountain + a path to the front
cyl("ring_pave", 1.75, 0.012, (0.2, -0.2, 0), toon("pave_ring", "#BFB29C", kind="stone"), seg=48, lines=False)
cyl("ring_inner", 1.5, 0.014, (0.2, -0.2, 0), toon("pave_in", "#D8CDB8", kind="stone"), seg=48, lines=False)

# --- the arch landmark (plane along X, facing the viewer's lower left)
AX, AY = -0.2, 1.35
arch = poly_prism("arch", arch_pts(4.0, 4.7, 0.55, 24), 0.6, (AX, AY, 0.25), gold, axis="y")
inner = poly_prism("arch_glow", arch_pts(2.95, 4.13, 0.08, 24), 0.64, (AX, AY, 0.25), emit("arch_glow", "#FFD98A", 1.4), axis="y")
for sx in (-1, 1):
    box(f"arch_foot{sx}", (0.85, 0.95, 0.25), (AX + sx * 1.72, AY, 0), stone)
    box(f"arch_cap{sx}", (0.7, 0.8, 0.08), (AX + sx * 1.72, AY, 1.6), stone_d)
# keystone
box("keystone", (0.5, 0.75, 0.55), (AX, AY, 4.5), stone)
vt.anchor_point("arch_top", (AX, AY - 0.3, 4.95))
vt.anchor_point("arch_center", (AX, AY - 0.3, 2.7))
vt.anchor_point("arch_left", (AX - 1.75, AY - 0.3, 0.6))
vt.anchor_point("arch_right", (AX + 1.75, AY - 0.3, 0.6))

# --- fountain under the arch
FX, FY = 0.2, -0.2
cyl("basin", 1.05, 0.38, (FX, FY, 0), stone, seg=32)

water = cyl("water", 0.95, 0.02, (FX, FY, 0.38), emit("water", "#5EC4C0", 1.1), seg=32, lines=False)
cyl("column", 0.16, 0.85, (FX, FY, 0.35), stone, seg=16)
cyl("bowl", 0.18, 0.18, (FX, FY, 1.15), stone, seg=16, r2=0.48)
cyl("bowl_water", 0.42, 0.02, (FX, FY, 1.3), emit("water2", "#7FD6D0", 1.1), seg=24, lines=False)
vt.anchor_point("fountain_top", (FX, FY, 1.35))
vt.anchor_point("fountain_water", (FX, FY, 0.4))
for i, ang in enumerate((0, 90, 180, 270)):
    a = math.radians(ang)
    vt.anchor_point(f"water_{i}", (FX + math.cos(a) * 0.95, FY + math.sin(a) * 0.95, 0.4))

# --- benches around the fountain
P.bench("bench1", (-1.9, -0.6), w=1.3, facing="x", wood="#A8774C")
P.bench("bench2", (1.1, -2.3), w=1.3, facing="y", wood="#A8774C")
P.bench("bench3", (2.6, 0.9), w=1.3, facing="y", wood="#A8774C")

# --- lamps
for i, (x, y) in enumerate(((-3.3, 3.3), (3.2, 3.2), (-3.2, -3.2), (3.3, -3.3), (-3.3, 0.2), (0.2, -3.3))):
    P.lamp_post(f"lamp{i}", (x, y), h=2.0, color="#2B3442", glow="#FFD27A")
    vt.anchor_point(f"lamp{i}", (x, y, 1.88))


# --- trees in grass planters
def tree(n, x, y, s=1.0):
    box(f"{n}_planter", (1.0 * s, 1.0 * s, 0.28), (x, y, 0), stone_d)
    box(f"{n}_grass", (0.86 * s, 0.86 * s, 0.05), (x, y, 0.28), toon(f"grass_{n}", "#6E9E4C", kind="foliage"))
    cyl(f"{n}_trunk", 0.08 * s, 0.9 * s, (x, y, 0.3), toon("trunk", "#6E4A33"), seg=8)
    lm = toon("leafA", "#5E9A4E", kind="foliage")
    lm2 = toon("leafB", "#4C8443", kind="foliage")
    sphere(f"{n}_c1", 0.55 * s, (x, y, 1.45 * s), lm, seg=10, rings=7)
    sphere(f"{n}_c2", 0.38 * s, (x + 0.3 * s, y - 0.25 * s, 1.25 * s), lm2, seg=9, rings=6)
    sphere(f"{n}_c3", 0.36 * s, (x - 0.3 * s, y + 0.2 * s, 1.85 * s), lm, seg=9, rings=6)


tree("treeA", -3.0, 2.0, 1.0)
tree("treeB", 2.1, 3.1, 1.0)
tree("treeC", 3.1, -1.6, 0.9)
tree("treeD", -1.4, -3.0, 0.85)

# --- notice board (left) and the Tribe Center sign (front right)
nb = P.board("notice", (-3.15, -1.55), 1.3, 0.85, 0.55, facing="x", frame="#6E4A33", surface="#3A4658")
vt.anchor_quad("notice", nb)
box("sign_base", (0.35, 2.0, 0.45), (2.0, -2.35, 0), stone_d, rot_z=0)
sign = box("sign_board", (0.14, 2.1, 0.62), (2.05, -2.35, 0.45), toon("sign_board", "#1C2430"))
sign_face = plane("sign_face", 2.0, 0.52, (2.125, -2.35, 0.76), toon("sign_face", "#222C3A"), "x")
vt.anchor_quad("sign", sign_face)

# planters with flowers at the front edge
for i, (x, y) in enumerate(((3.4, 2.0), (-2.0, -3.4))):
    box(f"fl{i}", (0.6, 0.6, 0.3), (x, y, 0), stone_d)
    for j, c in enumerate(("#E98AA8", "#F2C06B", "#E2574C")):
        sphere(f"fl{i}_{j}", 0.12, (x - 0.15 + j * 0.15, y + (j % 2) * 0.12 - 0.06, 0.36), toon(f"flower{c}", c), seg=8, rings=5)

vt.point_light("arch_light", (AX, AY - 0.6, 2.5), "#FFC870", energy=220, radius=1.0)
vt.point_light("fountain_light", (FX, FY, 0.7), "#72C6BD", energy=60, radius=0.6)
vt.finish("plaza")
