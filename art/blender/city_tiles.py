"""City ground tiles (one cell each) on the TILE canvas: 512 x 256, cell top vertex (256, 0).
Geometry overshoots the cell; art/city-pack.mjs crops every tile to the cell diamond
(+1 px bleed) so neighbours meet seamlessly. Everything sits at z = 0 (flat ground);
only curbs, hedges and signs rise a little (kept inside the canvas).
  blender -b --factory-startup -P art/blender/city_tiles.py -- [--only road-ns,park]
Grid -> Blender: grid +x = Blender +X (screen down-right), grid +y = Blender -Y (screen down-left).
  road-ns : lanes along grid y   (cars move screen up-right <-> down-left)
  road-ew : lanes along grid x   (cars move screen up-left  <-> down-right)
  water-edge-<side>: the LAND (quay) is along that screen edge of the diamond:
     nw = grid x-1 side, se = grid x+1 side, ne = grid y-1 side, sw = grid y+1 side
"""
import os, sys, math, time, random
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy
import vt_scene as vt
import vt_city as C
from vt_scene import box, cyl, plane, sphere, toon, emit, hex_rgb

OUT = os.path.join(HERE, "..", "renders", "city")
T = vt.TILE
HT = T / 2
M = 0.25  # overshoot beyond the cell

ASPHALT = ("#2E333B", "#2B3038")
LANE_GLOW = "#8FE3DA"


def asphalt(x0, x1, y0, y1):
    m = vt.tex_mat("city_asphalt", ASPHALT[0], ASPHALT[1], "#272B32", 1.0, 1.0, 0.004, kind="stone", mottle=0.0)
    return box("asphalt", (x1 - x0, y1 - y0, 0.01), ((x0 + x1) / 2, (y0 + y1) / 2, -0.01), m)


def pavers(x0, x1, y0, y1, z=0.0, name="paver"):
    m = vt.tex_mat("city_pavers", "#D9DCE0", "#D1D5DA", "#B4BAC2", 0.5, 0.5, 0.01, kind="stone", mottle=0.0)
    return box(name, (x1 - x0, y1 - y0, 0.04), ((x0 + x1) / 2, (y0 + y1) / 2, z - 0.04 + 0.04), m)


def line(x0, y0, x1, y1, w=0.05, color="#E9EEF2", glow=None, z=0.002, name="line"):
    L = math.hypot(x1 - x0, y1 - y0)
    ang = math.degrees(math.atan2(y1 - y0, x1 - x0))
    o = box(name, (L, w, 0.004), ((x0 + x1) / 2, (y0 + y1) / 2, z), emit(f"line_{glow or color}", glow or color, 1.6 if glow else 0.85), rot_z=ang, lines=False)
    if glow:
        o["vt_light"] = True
        o["vt_light_color"] = glow
    return o


def dashed(axis, offset, color="#E9EEF2", period=1.0, dash=0.5, w=0.05):
    """Dashed line along `axis` ('x' or 'y') at `offset`, seamless every 4 units."""
    n = int((T + 2 * M) / period) + 2
    for i in range(-n // 2, n // 2 + 1):
        c = i * period
        if axis == "x":
            line(c - dash / 2, offset, c + dash / 2, offset, w, color)
        else:
            line(offset, c - dash / 2, offset, c + dash / 2, w, color)


def road(axis):
    """Full-cell road; lanes along `axis` (x = grid x, y = grid y)."""
    asphalt(-HT - M, HT + M, -HT - M, HT + M)
    dashed(axis, 0.0)
    for s in (-1, 1):
        o = s * (HT - 0.32)
        if axis == "x":
            line(-HT - M, o, HT + M, o, 0.035, glow=LANE_GLOW)
        else:
            line(o, -HT - M, o, HT + M, 0.035, glow=LANE_GLOW)


def zebra(axis, at, width=0.7):
    """Crosswalk stripes across a road whose lanes run along `axis`, centred at `at`."""
    m = "#EEF1F4"
    n = 9
    for i in range(n):
        c = -HT + 0.3 + (T - 0.6) * (i + 0.5) / n
        if axis == "x":  # stripes run along x, spread across y
            line(at - width / 2, c, at + width / 2, c, 0.16, m)
        else:
            line(c, at - width / 2, c, at + width / 2, 0.16, m)


def tile_road_cross():
    asphalt(-HT - M, HT + M, -HT - M, HT + M)
    for s in (-1, 1):
        zebra("x", s * (HT - 0.55))
        zebra("y", s * (HT - 0.55))
    # glowing intersection ring (futuristic traffic hub)
    ring = cyl("hub", 0.55, 0.004, (0, 0, 0.002), emit("hub", LANE_GLOW, 1.6), seg=48)
    ring["vt_light"] = True
    ring["vt_light_color"] = LANE_GLOW
    cyl("hub_in", 0.5, 0.005, (0, 0, 0.003), vt.tex_mat("city_asphalt", ASPHALT[0], ASPHALT[1], "#272B32", 1.0, 1.0, 0.004, kind="stone", mottle=0.0), seg=48)


def curb_ring(inset, h=0.05):
    """Raised sidewalk across the cell with a curb (light line at night) at `inset` from the edge."""
    pv = vt.tex_mat("city_pavers", "#D9DCE0", "#D1D5DA", "#B4BAC2", 0.5, 0.5, 0.01, kind="stone", mottle=0.0)
    box("sidewalk", (T + 2 * M, T + 2 * M, h), (0, 0, 0), pv)
    curb = toon("curb", "#B9BFC7", kind="stone")
    e = HT - inset
    for (sx, sy, lx, ly) in ((T + 2 * M, 0.06, 0, -e), (T + 2 * M, 0.06, 0, e), (0.06, T + 2 * M, -e, 0), (0.06, T + 2 * M, e, 0)):
        box("curb", (sx, sy, h + 0.01), (lx, ly, 0), curb)


def tile_sidewalk_block():
    """Under each building: pavers over the whole cell, a curb ring at the cell edge, a light
    strip along the curb, and small tree pits at the four corners of the band."""
    pv = vt.tex_mat("city_pavers", "#D9DCE0", "#D1D5DA", "#B4BAC2", 0.5, 0.5, 0.01, kind="stone", mottle=0.0)
    box("sidewalk", (T - 0.08, T - 0.08, 0.05), (0, 0, 0), pv)
    asphalt(-HT - M, HT + M, -HT - M, HT + M)
    curb = toon("curb", "#B9BFC7", kind="stone")
    e = HT - 0.04
    for (sx, sy, lx, ly) in ((T, 0.08, 0, -e), (T, 0.08, 0, e), (0.08, T, -e, 0), (0.08, T, e, 0)):
        box("curb", (sx, sy, 0.06), (lx, ly, 0), curb)
    for (x0, y0, x1, y1) in ((-e + 0.1, -e + 0.1, e - 0.1, -e + 0.1), (e - 0.1, -e + 0.1, e - 0.1, e - 0.1),
                             (e - 0.1, e - 0.1, -e + 0.1, e - 0.1), (-e + 0.1, e - 0.1, -e + 0.1, -e + 0.1)):
        o = line(x0, y0, x1, y1, 0.025, glow="#FFE3B8", z=0.052)
    for (x, y) in ((-1.75, -1.75), (1.75, -1.75), (1.75, 1.75), (-1.75, 1.75)):
        box("pit", (0.22, 0.22, 0.012), (x, y, 0.05), toon("soil", "#5E8F4A", kind="foliage"))


def tile_park():
    lawn = vt.tex_mat("city_lawn", "#8DBB6A", "#86B463", "#7FAE5E", 1.0, 1.0, 0.0, kind="foliage", mottle=0.0)
    box("lawn", (T + 2 * M, T + 2 * M, 0.02), (0, 0, 0), lawn)
    pv = toon("park_path", "#E6E2DA", kind="stone")
    # cross paths that continue into neighbouring park cells
    box("path_x", (T + 2 * M, 0.55, 0.026), (0, 0, 0), pv)
    box("path_y", (0.55, T + 2 * M, 0.026), (0, 0, 0), pv)
    cyl("round", 0.85, 0.027, (0, 0, 0), pv, seg=40)
    cyl("pond", 0.55, 0.03, (0, 0, 0), emit("pond", "#5EB3C4", 0.9), seg=40)
    cyl("pond_rim", 0.6, 0.028, (0, 0, 0), toon("rim", "#F1F2F4"), seg=40)
    hedge = toon("hedge", "#5E8F4A", kind="foliage")
    for (x, y, sx, sy) in ((-1.25, -1.25, 1.1, 0.18), (1.25, 1.25, 1.1, 0.18), (-1.25, 1.25, 0.18, 1.1), (1.25, -1.25, 0.18, 1.1)):
        box("hedge", (sx, sy, 0.14), (x, y, 0.02), hedge)
    r = random.Random(3)
    for i in range(14):
        x, y = r.uniform(-1.8, 1.8), r.uniform(-1.8, 1.8)
        if abs(x) < 0.45 or abs(y) < 0.45:
            continue
        sphere("flower", 0.05, (x, y, 0.05), toon(f"fl{i % 3}", ("#E98AA8", "#F2C06B", "#F4F1E9")[i % 3]), seg=6, rings=4)
    for (x, y) in ((0.62, 0.62), (-0.62, -0.62), (0.62, -0.62), (-0.62, 0.62)):
        o = cyl("path_light", 0.04, 0.12, (x, y, 0.02), emit("path_light", "#FFE3B8", 1.6), seg=8)
        o["vt_light"] = True
        o["vt_light_color"] = "#FFE3B8"


def water_mat():
    m = bpy.data.materials.new("city_water")
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*hex_rgb("#1F5A6E"), 1)
    p.inputs["Roughness"].default_value = 0.08
    p.inputs["Coat Weight"].default_value = 1.0
    return m


def tile_water():
    box("water", (T + 2 * M, T + 2 * M, 0.01), (0, 0, -0.01), water_mat())


def tile_water_edge(side):
    """Quay (land) strip along one screen edge, water on the rest."""
    tile_water()
    land = 1.4  # quay depth
    pv = vt.tex_mat("city_pavers", "#D9DCE0", "#D1D5DA", "#B4BAC2", 0.5, 0.5, 0.01, kind="stone", mottle=0.0)
    edge = toon("quay_edge", "#F1F2F4", kind="stone")
    # side -> (axis normal, sign): nw = -X, se = +X, ne = +Y, sw = -Y (Blender)
    n = {"nw": ("x", -1), "se": ("x", 1), "ne": ("y", 1), "sw": ("y", -1)}[side]
    if n[0] == "x":
        cx = n[1] * (HT + M - (land + M) / 2)
        box("quay", (land + M, T + 2 * M, 0.08), (cx, 0, 0), pv)
        ex = n[1] * (HT - land)
        box("quay_lip", (0.08, T + 2 * M, 0.1), (ex, 0, 0), edge)
        o = line(ex - n[1] * 0.0, -HT - M, ex, HT + M, 0.03, glow=LANE_GLOW, z=0.101)
        for k in range(4):
            bol = cyl("bollard", 0.05, 0.16, (ex + n[1] * 0.2, -HT + 0.5 + k, 0.08), C.steel(), seg=10)
    else:
        cy = n[1] * (HT + M - (land + M) / 2)
        box("quay", (T + 2 * M, land + M, 0.08), (0, cy, 0), pv)
        ey = n[1] * (HT - land)
        box("quay_lip", (T + 2 * M, 0.08, 0.1), (0, ey, 0), edge)
        line(-HT - M, ey, HT + M, ey, 0.03, glow=LANE_GLOW, z=0.101)
        for k in range(4):
            cyl("bollard", 0.05, 0.16, (-HT + 0.5 + k, ey + n[1] * 0.2, 0.08), C.steel(), seg=10)


def tile_lot():
    """Lot for lease: sidewalk ring + a gravel plot + a small holo 'available' sign post."""
    tile_sidewalk_block()
    gravel = vt.tex_mat("city_gravel", "#C7C1B6", "#BDB7AC", "#B0AA9F", 0.125, 0.125, 0.0, kind="stone", mottle=0.0)
    box("plot", (C.B, C.B, 0.055), (0, 0, 0), gravel)
    # dashed glowing outline of the plot
    h = C.H
    for (x0, y0, x1, y1) in ((-h, -h, h, -h), (h, -h, h, h), (h, h, -h, h), (-h, h, -h, -h)):
        n = 8
        for i in range(n):
            t0, t1 = i / n, (i + 0.55) / n
            line(x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0, x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1, 0.04, glow="#F2C06B", z=0.058)
    # sign post near the front corner
    cyl("post", 0.025, 0.42, (0.9, -0.9, 0.055), C.steel(), seg=8)
    b = box("sign", (0.5, 0.04, 0.26), (0.9, -0.92, 0.4), C.white())
    face = plane("sign_face", 0.44, 0.2, (0.9, -0.941, 0.53), emit("lot_sign", "#F2C06B", 1.2), "y")
    face["vt_light"] = True
    face["vt_light_color"] = "#F2C06B"
    return {"sign": face}


TILES = {
    "road-ns": lambda: road("y"),
    "road-ew": lambda: road("x"),
    "road-ns-crosswalk": lambda: (road("y"), zebra("y", 0.0)),
    "road-ew-crosswalk": lambda: (road("x"), zebra("x", 0.0)),
    "road-cross": tile_road_cross,
    "sidewalk-block": tile_sidewalk_block,
    "park": tile_park,
    "water": tile_water,
    "water-edge-nw": lambda: tile_water_edge("nw"),
    "water-edge-ne": lambda: tile_water_edge("ne"),
    "water-edge-se": lambda: tile_water_edge("se"),
    "water-edge-sw": lambda: tile_water_edge("sw"),
    "lot-for-lease": tile_lot,
}

if __name__ == "__main__":
    args = vt.parse_args()
    only = [s for s in args.get("only", "").split(",") if s]
    t_all = time.time()
    for name, fn in TILES.items():
        if only and name not in only:
            continue
        t0 = time.time()
        vt.begin(floor=False, lines=False, center_y=128, canvas_h=256)
        r = fn()
        anchors = r if isinstance(r, dict) else {}
        for k, o in anchors.items():
            vt.anchor_quad(k, o)
        vt.STATE["mask"] = []
        vt.finish(f"tile-{name}", OUT)
        lit = any(o.get("vt_light") for o in bpy.context.scene.objects)
        if lit:
            C._pass(os.path.join(OUT, f"tile-{name}-lights.png"), lambda o, r: o.get("vt_light_color") if o.get("vt_light") else None)
        print(f"[tiles] {name:20s} {time.time() - t0:5.1f}s", flush=True)
    print(f"[tiles] total {time.time() - t_all:.1f}s")
