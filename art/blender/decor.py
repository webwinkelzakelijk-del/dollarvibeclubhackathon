"""Decor sprites for the world map (Lane C): rendered one by one with the room camera
and octane look at the tile origin, then packed by art/decor-sheet.mjs into
public/world/decor.webp + decor.json (anchor = the object's foot on the ground)."""
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vt_scene as vt
import vt_props as P
import vt_pavilion as V
from vt_scene import box, cyl, sphere, toon, emit


def tree_a():
    box("planter", (0.9, 0.9, 0.4), (0, 0, 0), toon("planter_w", "#F1EEE8"))
    box("soil", (0.8, 0.8, 0.03), (0, 0, 0.4), toon("hedge", "#5E8F4A", kind="foliage"))
    cyl("trunk", 0.06, 0.75, (0, 0, 0.42), toon("trunk", "#6E4A33"), seg=8)
    la, lb = toon("leafA", "#6FA35A", kind="foliage"), toon("leafB", "#57894A", kind="foliage")
    sphere("c1", 0.55, (0, 0, 1.55), la, seg=12, rings=8)
    sphere("c2", 0.38, (0.3, -0.25, 1.3), lb, seg=10, rings=7)
    sphere("c3", 0.35, (-0.3, 0.25, 1.95), la, seg=10, rings=7)
    return {"head": (0, 0, 2.3)}


def tree_b():
    cyl("pot", 0.36, 0.42, (0, 0, 0), toon("pot_round", "#E9E5DD"), seg=24, r2=0.4)
    cyl("soil", 0.36, 0.02, (0, 0, 0.42), toon("hedge", "#5E8F4A", kind="foliage"), seg=24)
    cyl("trunk", 0.05, 0.6, (0, 0, 0.42), toon("trunk", "#6E4A33"), seg=8)
    la, lb = toon("leafC", "#4F8A4A", kind="foliage"), toon("leafD", "#3F7442", kind="foliage")
    cyl("cone1", 0.48, 1.0, (0, 0, 0.8), lb, seg=12, r2=0.18)
    cyl("cone2", 0.38, 0.9, (0, 0, 1.4), la, seg=12, r2=0.0)
    return {"head": (0, 0, 2.3)}


def lamp(lit):
    m = toon("lamp_metal", "#2A2E36", kind="metal")
    cyl("base", 0.13, 0.1, (0, 0, 0), m, seg=12)
    cyl("pole", 0.035, 2.1, (0, 0, 0.1), m, seg=10)
    box("arm", (0.42, 0.05, 0.05), (0.18, 0, 2.15), m)
    box("head", (0.26, 0.18, 0.08), (0.36, 0, 2.08), m)
    box("lens", (0.22, 0.14, 0.02), (0.36, 0, 2.065), emit("lamp_lens", "#FFE3B8", 4.0 if lit else 0.4))
    if lit:
        vt.point_light("lamp_pool", (0.36, 0, 1.95), "#FFD9A8", energy=90, radius=0.2)
    return {"head": (0.36, 0, 2.06)}


def bench():
    P.bench("bench", (0, 0), w=1.3, facing="y", wood="#C9A27A")
    return {}


def bollard():
    cyl("bol", 0.09, 0.6, (0, 0, 0), toon("lamp_metal", "#2A2E36", kind="metal"), seg=14)
    cyl("bol_l", 0.09, 0.07, (0, 0, 0.54), emit("bol_glow", "#FFE3B8", 3.0), seg=14)
    return {"head": (0, 0, 0.58)}


def flower_bed():
    box("bed", (1.2, 0.6, 0.28), (0, 0, 0), toon("planter_w", "#F1EEE8"))
    box("soil", (1.1, 0.5, 0.03), (0, 0, 0.28), toon("soil", "#6E5440", kind="soft"))
    cols = ["#E98AA8", "#F2C06B", "#E2574C", "#F4F1E9", "#B48AE0"]
    k = 0
    for i in range(6):
        for j in range(3):
            x, y = -0.45 + i * 0.18, -0.15 + j * 0.15
            cyl(f"st{k}", 0.012, 0.12, (x, y, 0.3), toon("stem", "#5E8F4A", kind="foliage"), seg=5)
            sphere(f"fl{k}", 0.06, (x, y, 0.44), toon(f"fl{cols[k % 5]}", cols[k % 5], kind="foliage"), seg=8, rings=5)
            k += 1
    return {}


def walker(name, color, rot, stride):
    """Walking figure: legs apart along the walking direction."""
    m = toon(f"person_{color}", color)
    skin = toon("person_head", "#D9CFC2")
    a = math.radians(rot)
    from mathutils import Vector
    hip_z = 0.76
    for side in (-1, 1):
        off = Vector((math.cos(a + math.pi / 2), math.sin(a + math.pi / 2), 0)) * 0.05 * side
        foot = off + Vector((math.cos(a), math.sin(a), 0)) * math.tan(math.radians(stride)) * hip_z * side
        hip = off + Vector((0, 0, hip_z))
        d = hip - foot
        leg = cyl(f"{name}_leg{side}", 0.045, d.length, (0, 0, 0), m, seg=8)
        leg.rotation_euler = d.normalized().to_track_quat("Z", "Y").to_euler()
        leg.location = foot
    cyl(f"{name}_torso", 0.11, 0.52, (0, 0, 0.72), m, seg=12, r2=0.13)
    sphere(f"{name}_sh", 0.13, (0, 0, 1.22), m, seg=12, rings=6, scale=(1, 0.8, 0.45))
    sphere(f"{name}_head", 0.1, (0, 0, 1.42), skin, seg=12, rings=8, scale=(1, 1, 1.15))
    return {}


def person(color, rot):
    V.person("p", (0, 0), rot=rot, color=color)
    return {}


SPRITES = {
    "tree-a": tree_a,
    "tree-b": tree_b,
    "lamp": lambda: lamp(False),
    "lamp-lit": lambda: lamp(True),
    "bench": bench,
    "bollard-lit": bollard,
    "person-1": lambda: person("#3B4352", 30),
    "person-2": lambda: person("#F2C06B", 200),
    "person-walk-1": lambda: walker("w1", "#4E7FD1", 135, 14),
    "person-walk-2": lambda: walker("w2", "#E2574C", 315, 14),
    "flower-bed": flower_bed,
}

for name, fn in SPRITES.items():
    vt.begin(floor=False, lines=False)
    extra = fn()
    vt.anchor_point("foot", (0, 0, 0))
    if "head" in extra:
        vt.anchor_point("glow", extra["head"])
    vt.finish(f"decor-{name}")
