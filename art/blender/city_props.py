"""City props, rendered one by one at the cell origin with the room camera + octane look,
packed by art/city-props-pack.mjs into public/city/props.webp + props.json.
Heading convention: '-f' = moving toward screen down-right (grid +x, front visible);
'-b' = moving toward screen up-left (grid -x, rear visible). Mirror horizontally
(scaleX(-1)) for the grid-y axis (down-left / up-right).
Ground props: anchor = foot on the ground. Flying props: anchor = craft centre
(the renderer adds the altitude)."""
import os, sys, math, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy
from mathutils import Vector
import vt_scene as vt
import vt_city as C
from vt_scene import box, cyl, plane, sphere, toon, emit, poly_prism

OUT = os.path.join(HERE, "..", "renders", "city")
CAR_COLORS = {"white": "#F1F2F4", "silver": "#B9C0C8", "graphite": "#3A3F48", "navy": "#2E4466", "sand": "#D8CBB4", "sage": "#8FA89A"}


def pod(color, length=0.9, width=0.42, height=0.3, z=0.0, name="pod"):
    """Sleek car body along +X (front at +X): side profile extruded across Y."""
    L, Hh = length, height
    prof = [(-L / 2, 0.06), (L / 2 - 0.08, 0.06), (L / 2, 0.12), (L / 2 - 0.02, 0.17), (L * 0.18, 0.2),
            (L * 0.02, Hh), (-L * 0.28, Hh), (-L / 2 + 0.04, 0.2), (-L / 2, 0.14)]
    body = poly_prism(f"{name}_body", prof, width, (0, 0, z), toon(f"car_{color}", color, kind="prop", mottle=0.0), axis="y")
    canopy = [(L * 0.16, 0.2), (L * 0.02, Hh - 0.015), (-L * 0.27, Hh - 0.015), (-L * 0.36, 0.2)]
    poly_prism(f"{name}_glass", canopy, width + 0.01, (0, 0, z), C.mat_glass(), axis="y")
    for s in (-1, 1):
        box(f"{name}_hl{s}", (0.02, 0.08, 0.025), (L / 2 - 0.005, s * (width / 2 - 0.07), z + 0.13), emit("headlight", "#F4FBFF", 3.0))
        box(f"{name}_tl{s}", (0.02, 0.1, 0.025), (-L / 2 + 0.004, s * (width / 2 - 0.07), z + 0.15), emit("taillight", "#FF4A4A", 2.5))
    box(f"{name}_led", (L * 0.7, width + 0.012, 0.012), (0, 0, z + 0.1), emit("car_led", "#9BE7DE", 1.4))
    return body


def car(color, heading):
    g = vt.group("car", (0, 0, 0), 0 if heading == "f" else 180)
    before = set(bpy.data.objects)
    pod(color, z=0.0)
    for x in (-0.28, 0.28):
        for s in (-1, 1):
            cyl("wheel", 0.07, 0.05, (x, s * 0.2, 0.07), toon("tyre", "#1C1F24"), seg=12, rot=(90, 0, 0))
    for o in set(bpy.data.objects) - before - {g}:
        if o.parent is None:
            o.parent = g
    return {}


def van(heading):
    g = vt.group("van", (0, 0, 0), 0 if heading == "f" else 180)
    before = set(bpy.data.objects)
    w = C.white()
    box("van_body", (1.15, 0.5, 0.48), (-0.05, 0, 0.06), w)
    poly_prism("van_nose", [(0.52, 0.06), (0.7, 0.06), (0.7, 0.3), (0.56, 0.5), (0.52, 0.54)], 0.5, (0, 0, 0), w, axis="y")
    poly_prism("van_glass", [(0.56, 0.32), (0.67, 0.3), (0.56, 0.48)], 0.51, (0, 0, 0), C.mat_glass(), axis="y")
    box("van_led", (1.1, 0.512, 0.02), (0, 0, 0.3), emit("car_led", "#9BE7DE", 1.4))
    for x in (-0.38, 0.4):
        for s in (-1, 1):
            cyl("wheel", 0.075, 0.05, (x, s * 0.23, 0.075), toon("tyre", "#1C1F24"), seg=12, rot=(90, 0, 0))
    box("hl", (0.02, 0.4, 0.03), (0.7, 0, 0.18), emit("headlight", "#F4FBFF", 3.0))
    for o in set(bpy.data.objects) - before - {g}:
        if o.parent is None:
            o.parent = g
    return {}


def flyer(color, heading, size):
    s = 1.0 if size == "s" else 1.35
    g = vt.group("flyer", (0, 0, 0), 0 if heading == "f" else 180)
    before = set(bpy.data.objects)
    pod(color, length=0.85 * s, width=0.4 * s, height=0.28 * s, z=-0.15 * s, name="fly")
    for x in (-0.25 * s, 0.25 * s):
        for sd in (-1, 1):
            cyl("thruster", 0.08 * s, 0.05, (x, sd * 0.26 * s, -0.1 * s), toon("thr", "#2A2E36", kind="metal"), seg=14)
            cyl("thr_glow", 0.06 * s, 0.01, (x, sd * 0.26 * s, -0.106 * s), emit("thr_glow", "#8FE3DA", 3.0), seg=14)
    for o in set(bpy.data.objects) - before - {g}:
        if o.parent is None:
            o.parent = g
    return {}


def drone():
    w = C.white()
    box("d_body", (0.18, 0.18, 0.07), (0, 0, -0.035), w)
    for a in (45, 135, 225, 315):
        r = math.radians(a)
        box("d_arm", (0.22, 0.025, 0.02), (math.cos(r) * 0.11, math.sin(r) * 0.11, -0.01), w, rot_z=a)
        cyl("d_rotor", 0.07, 0.008, (math.cos(r) * 0.21, math.sin(r) * 0.21, 0.01), toon("rotor", "#9AA2AC", kind="metal"), seg=16)
    box("d_box", (0.12, 0.12, 0.09), (0, 0, -0.13), toon("parcel", "#D8CBB4"))
    sphere("d_led", 0.025, (0.09, -0.09, 0.0), emit("drone_led", "#8FE3DA", 3.0), seg=8, rings=5)
    return {}


def maglev(part):
    w = C.white()
    L = 2.2 if part == "head" else 2.0
    if part == "head":
        prof = [(-L / 2, 0.0), (L / 2 - 0.6, 0.0), (L / 2, 0.12), (L / 2 - 0.15, 0.3), (L / 2 - 0.7, 0.46), (-L / 2, 0.46)]
    else:
        prof = [(-L / 2, 0.0), (L / 2, 0.0), (L / 2, 0.46), (-L / 2, 0.46)]
    poly_prism(f"ml_{part}", prof, 0.46, (0, 0, 0.06), w, axis="y")
    for k in range(5 if part == "car" else 3):
        x0 = -L / 2 + 0.2 + k * 0.38
        plane("ml_win", 0.28, 0.16, (x0 + 0.14, -0.232, 0.38), C.mat_glass(), "y")
        plane("ml_win2", 0.28, 0.16, (x0 + 0.14, 0.232, 0.38), C.mat_glass(), "y")
    box("ml_led", (L - 0.05 if part == "car" else L - 0.4, 0.47, 0.025), (-0.0 if part == "car" else -0.2, 0, 0.22), emit("ml_led", "#8FE3DA", 2.0))
    box("ml_skid", (L - 0.1, 0.3, 0.06), (0, 0, 0.0), toon("skid", "#3A3F48", kind="metal"))
    if part == "head":
        box("ml_hl", (0.02, 0.2, 0.04), (L / 2 - 0.02, 0, 0.18), emit("headlight", "#F4FBFF", 3.0))
    return {}


def hoverboat():
    w = C.white()
    prof = [(-0.6, 0.0), (0.45, 0.0), (0.7, 0.12), (0.55, 0.2), (-0.6, 0.2)]
    poly_prism("hb_hull", prof, 0.5, (0, 0, 0.06), w, axis="y")
    poly_prism("hb_glass", [(0.2, 0.26), (0.05, 0.44), (-0.3, 0.44), (-0.4, 0.26)], 0.36, (0, 0, 0.0), C.mat_glass(), axis="y")
    box("hb_glow", (1.1, 0.46, 0.02), (0, 0, 0.04), emit("hb_glow", "#8FE3DA", 2.5))
    return {}


def boat(kind):
    w = C.white()
    if kind == "yacht":
        poly_prism("y_hull", [(-0.9, 0.0), (0.7, 0.0), (1.0, 0.2), (-0.9, 0.2)], 0.6, (0, 0, 0), w, axis="y")
        box("y_cabin", (0.8, 0.44, 0.22), (-0.2, 0, 0.2), w)
        poly_prism("y_glass", [(0.2, 0.2), (0.32, 0.2), (0.2, 0.4)], 0.45, (0, 0, 0), C.mat_glass(), axis="y")
        box("y_band", (1.6, 0.61, 0.03), (0, 0, 0.1), toon("band", "#2E4466"))
    else:  # water taxi
        poly_prism("t_hull", [(-0.65, 0.0), (0.5, 0.0), (0.7, 0.16), (-0.65, 0.16)], 0.5, (0, 0, 0), toon("taxi_hull", "#2E4466"), axis="y")
        box("t_roof", (0.8, 0.52, 0.04), (-0.1, 0, 0.42), w)
        for x in (-0.45, 0.25):
            for s in (-1, 1):
                box("t_post", (0.03, 0.03, 0.26), (x, s * 0.23, 0.16), w)
        box("t_seats", (0.6, 0.4, 0.1), (-0.1, 0, 0.16), toon("seat", "#D8CBB4", kind="soft"))
    return {}


def lamp(lit):
    s = C.steel()
    cyl("lp_base", 0.08, 0.06, (0, 0, 0), s, seg=12)
    cyl("lp_pole", 0.03, 1.7, (0, 0, 0.06), C.white(), seg=12, r2=0.02)
    head = box("lp_head", (0.5, 0.07, 0.05), (0.2, 0, 1.76), C.white())
    box("lp_led", (0.42, 0.05, 0.012), (0.22, 0, 1.755), emit("lamp_led", "#FFE9C4", 4.0 if lit else 0.5))
    if lit:
        vt.point_light("lamp_pool", (0.22, 0, 1.6), "#FFD9A8", energy=70, radius=0.2)
    vt.anchor_point("glow", (0.22, 0, 1.74))
    return {}


def bench():
    w = C.white()
    box("b_seat", (0.9, 0.3, 0.05), (0, 0, 0.3), toon("bench_wood", "#C9A27A"))
    for x in (-0.38, 0.38):
        box("b_leg", (0.05, 0.3, 0.3), (x, 0, 0), w)
    return {}


def bus_stop():
    w = C.white()
    g = bpy.data.materials.new("shelter_glass")
    g.use_nodes = True
    p = g.node_tree.nodes.get("Principled BSDF")
    p.inputs["Transmission Weight"].default_value = 1.0
    p.inputs["Roughness"].default_value = 0.05
    box("bs_roof", (1.2, 0.55, 0.05), (0, 0.05, 1.05), w)
    box("bs_back", (1.15, 0.03, 0.9), (0, 0.28, 0.12), g)
    for x in (-0.55, 0.55):
        box("bs_post", (0.04, 0.04, 1.05), (x, 0.28, 0), C.steel())
    box("bs_bench", (0.8, 0.22, 0.04), (0, 0.18, 0.38), toon("bench_wood", "#C9A27A"))
    box("bs_screen_box", (0.3, 0.05, 0.55), (0.42, 0.26, 0.3), toon("bs_dark", "#22262D"))
    plane("bs_screen", 0.26, 0.5, (0.42, 0.234, 0.575), emit("bs_screen", "#8FE3DA", 1.4), "y")
    box("bs_led", (1.2, 0.56, 0.012), (0, 0.05, 1.04), emit("car_led", "#9BE7DE", 1.4))
    return {}


def holo_billboard():
    cyl("hb_pole", 0.05, 1.3, (0, 0, 0), C.steel(), seg=12)
    box("hb_frame", (1.4, 0.06, 0.8), (0, 0, 1.3), C.white())
    face = plane("hb_face", 1.32, 0.72, (0, -0.031, 1.7), emit("holo_face", "#BFE9FF", 1.0), "y")
    return {"billboard": face}


def pad_ring():
    tag = cyl("ring", 1.0, 0.012, (0, 0, 0.0), emit("pad_ring", "#BFE9FF", 3.0), seg=64)
    cyl("ring_in", 0.95, 0.014, (0, 0, 0.0), toon("pad", "#3A3F48"), seg=64)
    for i in range(12):
        a = 2 * math.pi * i / 12
        cyl("ring_lamp", 0.035, 0.03, (math.cos(a) * 1.08, math.sin(a) * 1.08, 0.0), emit("pad_lamp", "#BFE9FF", 3.0), seg=8)
    return {}


def tree(big):
    s = 1.3 if big else 1.0
    cyl("t_pit", 0.2 * s, 0.03, (0, 0, 0), toon("t_pit", "#5E8F4A", kind="foliage"), seg=12)
    cyl("t_trunk", 0.045 * s, 0.7 * s, (0, 0, 0.02), toon("trunk", "#6E4A33"), seg=8)
    la, lb = toon("leafA", "#6FA35A", kind="foliage"), toon("leafB", "#57894A", kind="foliage")
    sphere("t_c1", 0.38 * s, (0, 0, 1.0 * s), la, seg=12, rings=8)
    sphere("t_c2", 0.26 * s, (0.2 * s, -0.15 * s, 0.85 * s), lb, seg=10, rings=7)
    sphere("t_c3", 0.24 * s, (-0.18 * s, 0.16 * s, 1.28 * s), la, seg=10, rings=7)
    return {}


PROPS = {}
for cname, col in CAR_COLORS.items():
    for h in ("f", "b"):
        PROPS[f"car-{cname}-{h}"] = (lambda c=col, h=h: car(c, h))
for h in ("f", "b"):
    PROPS[f"van-{h}"] = (lambda h=h: van(h))
for i, (col, size) in enumerate((("#F1F2F4", "s"), ("#3A3F48", "s"), ("#B9C0C8", "l"), ("#2E4466", "l"))):
    for h in ("f", "b"):
        PROPS[f"flyer-{i + 1}-{h}"] = (lambda c=col, s=size, h=h: flyer(c, h, s))
PROPS.update({
    "drone": drone, "maglev-head": lambda: maglev("head"), "maglev-car": lambda: maglev("car"),
    "hoverboat": hoverboat, "boat-yacht": lambda: boat("yacht"), "boat-taxi": lambda: boat("taxi"),
    "lamp": lambda: lamp(False), "lamp-lit": lambda: lamp(True), "bench": bench, "bus-stop": bus_stop,
    "holo-billboard": holo_billboard, "pad-ring": pad_ring, "tree": lambda: tree(False), "tree-big": lambda: tree(True),
})

if __name__ == "__main__":
    args = vt.parse_args()
    only = [s for s in args.get("only", "").split(",") if s]
    t0 = time.time()
    for name, fn in PROPS.items():
        if only and not any(name.startswith(o) for o in only):
            continue
        vt.begin(floor=False, lines=False)
        a = fn() or {}
        vt.anchor_point("foot", (0, 0, 0))
        for k, o in a.items():
            vt.anchor_quad(k, o)
        vt.STATE["mask"] = []
        vt.finish(f"prop-{name}", OUT)
    print(f"[props] {len(PROPS)} props in {time.time() - t0:.1f}s")
