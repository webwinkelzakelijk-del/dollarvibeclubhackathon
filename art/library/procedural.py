"""Procedural (code-made) half of the city library, in the kit's own material language.
  blender -b --factory-startup -P art/library/procedural.py
Reuses art/blender/city3d/kit.py (setup, semantic materials, build()) so every part matches
the core kit exactly. Modelled at 4 units per cell (build() scales by 1/4).
Exports public/city3d/library-styles.raw.glb (style variants, extra roofs, toppers, sky
bridges) and library-civic.raw.glb (plaza + event features, street furniture, waterfront,
people silhouettes), and merges entries into art/library/library-report.json.
"""
import os, sys, math, json
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "art", "blender", "city3d"))
sys.path.insert(0, os.path.join(ROOT, "art", "blender"))
import kit as K  # sets up the gltf look, contract heights, SEM materials, build()
import bpy
import vt_scene as vt
import vt_city as C
import vt_props as P
import vt_pavilion as V
import city_props as PR
from vt_scene import box, cyl, plane, sphere, emit, gltf_mat, poly_prism, arch_pts

H, B = C.H, C.B
HG, HF = C.HG, C.HF
CAT = {}


def mk(name, fn, cat, kind="part"):
    ob = K.build(name, fn, kind)
    CAT[name] = cat
    return ob


def with_params(fn, **params):
    """Run a vt_city builder with temporarily changed module constants (radii, ...)."""
    def run():
        old = {k: getattr(C, k) for k in params}
        for k, v in params.items():
            setattr(C, k, v)
        try:
            return fn()
        finally:
            for k, v in old.items():
                setattr(C, k, v)
    return run


def plus(fn, *extras):
    def run():
        r = fn() or {}
        for e in extras:
            e()
        return r
    return run


# ----------------------------------------------------------- style variants ---
def fins(color_mask=True, n=7, depth=0.12, w=0.035, z0=0.0, z1=None, face_set=("L", "R")):
    def run():
        z1_ = HF if z1 is None else z1
        for face in face_set:
            for i in range(1, n):
                o = C.face_box(face, B * i / n, z0, w, z1_ - z0, depth, C.white())
                if color_mask:
                    C.tag(o, mask=True)
    return run


def balconies(z=0.0):
    def run():
        rail = bpy.data.materials.new("rail_glass")
        rail.use_nodes = True
        for face in ("L", "R"):
            for a in (B * 0.3, B * 0.72):
                C.face_box(face, a, z, 0.9, 0.05, 0.36, C.white())
                C.face_box(face, a, z + 0.05, 0.9, 0.18, 0.02, rail, out=-0.34)
    return run


def led_vertical(n=4):
    def run():
        for face in ("L", "R"):
            for i in range(n):
                o = C.face_box(face, B * (i + 0.5) / n, 0.04, 0.04, HF - 0.08, 0.02, emit("city_led", "#F4F6F8", 0.9))
                C.tag(o, mask=True)
    return run


def pilasters():
    def run():
        for face in ("L", "R"):
            for i in range(0, 4):
                C.face_box(face, 0.03 + (B - 0.06) * i / 3, -0.0, 0.07, HF, 0.06, C.neutral("loft_steel", "#3B4048", "metal"))
    return run


def studio_floor_v2():
    C.rprism("core", H, 0.05, 0.0, HF, C.neutral("graphite", "#2C3038"))
    scr = C.face_plane("L", B * 0.5, 0.06 + (HF - 0.12) / 2, B - 0.16, HF - 0.12, emit("screen_panel", "#DDE3EA", 0.9))
    C.tag(scr, mask=True)
    g = C.face_plane("R", B * 0.5, 0.1 + (HF - 0.22) / 2, B - 0.3, HF - 0.22, C.mat_glass())
    C.tag(g, light=True)
    return dict(sign=None, logo=C._logo_plane(HF + 0.1, 0.34))


def landmark_floor_v3():
    w_ = C.neutral("lm_white", "#F5F3EE")
    C.rprism("core", H, 0.3, 0.0, HF, w_)
    for face in ("L", "R"):
        for i in range(3):
            a = B * (i + 0.5) / 3
            ww, hh = 0.62, HF - 0.08
            g = C.face_plane(face, a, 0.04 + (hh - ww / 2) / 2, ww - 0.02, hh - ww / 2, C.mat_glass(), off=0.006)
            C.tag(g, light=True)
            C.tag(C._arch_window(face, a, 0.04, ww, hh, emit("city_led", "#F4F6F8", 0.9)), mask=True)
    return dict(sign=None, logo=C._logo_plane(HF + 0.1, 0.3))


VARIANTS = {
    "glass-tower": {
        "v2": (with_params(C.glass_ground, R_GT=0.12), plus(with_params(C.glass_floor, R_GT=0.12), fins(n=9, depth=0.1))),
        "v3": (with_params(C.glass_ground, R_GT=1.0), with_params(C.glass_floor, R_GT=1.0)),
        "v4": (with_params(C.glass_ground, R_GT=0.6), plus(with_params(C.glass_floor, R_GT=0.6), led_vertical(3))),
    },
    "office": {
        "v2": (with_params(C.office_ground, R_OF=0.04), plus(with_params(C.office_floor, R_OF=0.04), fins(n=10, depth=0.16, w=0.05, color_mask=False))),
        "v3": (with_params(C.office_ground, R_OF=0.55), plus(with_params(C.office_floor, R_OF=0.55), balconies(0.0))),
        "v4": (C.office_ground, plus(C.office_floor, led_vertical(5))),
    },
    "brick-loft": {
        "v2": (C.loft_ground, plus(C.loft_floor, pilasters())),
        "v3": (plus(C.loft_ground, pilasters()), plus(C.loft_floor, fins(n=6, depth=0.08, w=0.05))),
        "v4": (C.loft_ground, plus(C.loft_floor, balconies(0.0))),
    },
    "storefront": {
        "v2": (with_params(C.store_ground, R_ST=0.25), with_params(C.store_floor, R_ST=0.25)),
        "v3": (with_params(C.store_ground, R_ST=1.25), with_params(C.store_floor, R_ST=1.25)),
        "v4": (C.store_ground, plus(C.store_floor, balconies(0.0))),
    },
    "studio": {
        "v2": (C.studio_ground, studio_floor_v2),
        "v3": (plus(C.studio_ground, led_vertical(6)), plus(C.studio_floor, led_vertical(6))),
        "v4": (C.studio_ground, plus(studio_floor_v2, fins(n=8, depth=0.1, face_set=("R",)))),
    },
    "landmark": {
        "v2": (C.landmark_ground, landmark_floor_v3),
        "v3": (plus(C.landmark_ground, fins(n=6, depth=0.14, w=0.08, color_mask=False, z1=HG)), plus(C.landmark_floor, fins(n=6, depth=0.14, w=0.08, color_mask=False))),
        "v4": (C.landmark_ground, plus(landmark_floor_v3, led_vertical(3))),
    },
}


# ------------------------------------------------------- roofs + toppers ---
def roof_solar():
    C._roof_base()
    pm = C.neutral("solar", "#24324A", "metal")
    for i in range(3):
        for j in range(3):
            p = box("panel", (0.75, 0.55, 0.04), (-1.0 + i * 1.0, -0.9 + j * 0.9, 0.25), pm)
            p.rotation_euler = (math.radians(-22), 0, 0)
            cyl("leg", 0.02, 0.22, (-1.0 + i * 1.0, -0.9 + j * 0.9, 0.04), C.steel(), seg=6)
    return {}


def roof_pool():
    C._roof_base()
    box("deck", (B - 0.1, B - 0.1, 0.05), (0, 0, 0.04), C.neutral("deck", "#E3DCCF"))
    box("pool", (B * 0.62, B * 0.42, 0.02), (-0.15, 0.3, 0.085), emit("pool_water", "#5ECFE0", 0.6))
    box("pool_rim", (B * 0.66, B * 0.46, 0.06), (-0.15, 0.3, 0.04), C.white())
    for i, (x, y) in enumerate(((0.9, -0.9), (0.4, -1.0), (-0.1, -1.05))):
        box(f"lounger{i}", (0.18, 0.5, 0.08), (x, y, 0.09), C.neutral("lounger", "#F4F2EE", "soft"))
    C.tag(cyl("umb", 0.4, 0.1, (1.1, 0.9, 0.62), C.neutral("umbrella", "#FFFFFF", "soft"), seg=16, r2=0.02), mask=True)
    cyl("umb_pole", 0.014, 0.6, (1.1, 0.9, 0.06), C.steel(), seg=6)
    return {}


def topper_crown():
    """Skyscraper crown: stepped rings with LED edges and a slim spire."""
    C._roof_base()
    w = C.white()
    for k, (h, r) in enumerate(((0.35, 1.25), (0.3, 0.95), (0.3, 0.65))):
        z = sum(x[0] for x in ((0.35, 1.25), (0.3, 0.95), (0.3, 0.65))[:k]) + 0.05
        C.rprism(f"crown{k}", r, r * 0.35, z, z + h, w)
        C.tag(C.rprism(f"crown_led{k}", r + 0.02, r * 0.35 + 0.02, z + h - 0.03, z + h - 0.005, emit("city_led", "#F4F6F8", 0.9)), mask=True)
    cyl("spire", 0.06, 1.3, (0, 0, 1.0), w, seg=12, r2=0.01)
    C.tag(sphere("beacon", 0.05, (0, 0, 2.3), emit("beacon", "#FF5A4A", 2.2), seg=8, rings=5), light=True)
    return {}


def topper_halo():
    """Halo topper: a floating LED ring on four slim posts."""
    C._roof_base()
    for (x, y) in ((-1.0, -1.0), (1.0, -1.0), (1.0, 1.0), (-1.0, 1.0)):
        cyl("post", 0.04, 0.9, (x, y, 0.05), C.steel(), seg=8)
    ring = cyl("halo", 1.45, 0.08, (0, 0, 0.95), C.white(), seg=48)
    inner = cyl("halo_in", 1.3, 0.09, (0, 0, 0.945), C.neutral("roof", "#D9DDE2", "stone"), seg=48)
    C.tag(cyl("halo_led", 1.47, 0.025, (0, 0, 0.975), emit("city_led", "#F4F6F8", 0.9), seg=48), mask=True)
    return {}


def topper_spires():
    C._roof_base()
    w = C.white()
    for (x, y, h) in ((-0.6, 0.5, 1.4), (0.5, 0.6, 1.9), (0.2, -0.5, 1.1)):
        cyl("spire", 0.12, h, (x, y, 0.05), w, seg=10, r2=0.02)
        C.tag(cyl("spire_led", 0.13 * (1 - 0.6 / h) + 0.02, 0.02, (x, y, 0.05 + 0.6), emit("city_led", "#F4F6F8", 0.9), seg=10), mask=True)
    return {}


def topper_wind():
    C._roof_base()
    w = C.white()
    for (x, y) in ((-0.7, 0.6), (0.7, 0.6), (0.0, -0.7)):
        cyl("mast", 0.04, 0.9, (x, y, 0.05), w, seg=8)
        for k in range(3):
            b = box("blade", (0.05, 0.5, 0.02), (x, y + 0.0, 0.95), w)
            b.rotation_euler = (math.radians(k * 120), 0, math.radians(45))
    return {}


# ------------------------------------------------------------- sky bridges ---
def skybridge(length):
    """Glass sky bridge along X (model units), floor at z=0, origin at its centre."""
    def run():
        w = C.white()
        box("deck", (length, 0.7, 0.08), (0, 0, 0), w)
        box("roof", (length, 0.72, 0.06), (0, 0, 0.5), w)
        g = bpy.data.materials.new("city_glass_bridge")
        C.tag(box("glass_l", (length, 0.02, 0.42), (0, -0.34, 0.08), C.mat_glass()), light=False)
        box("glass_r", (length, 0.02, 0.42), (0, 0.34, 0.08), C.mat_glass())
        C.tag(box("led_l", (length, 0.03, 0.025), (0, -0.37, 0.06), emit("city_led", "#F4F6F8", 0.9)), mask=True)
        C.tag(box("led_r", (length, 0.03, 0.025), (0, 0.37, 0.06), emit("city_led", "#F4F6F8", 0.9)), mask=True)
        return {}
    return run


# ------------------------------------------------------- plaza / event ---
def fountain():
    w = C.white()
    cyl("basin", 1.0, 0.25, (0, 0, 0), w, seg=40)
    cyl("water", 0.92, 0.02, (0, 0, 0.25), emit("fountain_water", "#7FD6E0", 0.8), seg=40)
    cyl("tier", 0.35, 0.5, (0, 0, 0.25), w, seg=24, r2=0.25)
    cyl("bowl", 0.5, 0.08, (0, 0, 0.75), w, seg=32)
    cyl("water2", 0.45, 0.02, (0, 0, 0.83), emit("fountain_water", "#7FD6E0", 0.8), seg=32)
    C.tag(cyl("led", 1.02, 0.03, (0, 0, 0.2), emit("city_led", "#F4F6F8", 0.9), seg=40), mask=True)
    return {}


def stage():
    """Event / launch stage: platform, truss, LED wall (Billboard_Face), spots."""
    w = C.white()
    st = C.steel()
    box("platform", (2.6, 1.6, 0.3), (0, 0.2, 0), C.neutral("stage", "#2C3038"))
    C.tag(box("edge_led", (2.62, 0.03, 0.03), (0, -0.61, 0.28), emit("city_led", "#F4F6F8", 0.9)), mask=True)
    for x in (-1.25, 1.25):
        box("truss", (0.1, 0.1, 2.0), (x, 0.9, 0.3), st)
    box("truss_top", (2.6, 0.1, 0.1), (0, 0.9, 2.3), st)
    box("wall", (2.2, 0.1, 1.3), (0, 0.95, 0.75), C.neutral("graphite", "#2C3038"))
    face = plane("led_wall", 2.1, 1.2, (0, 0.895, 1.4), emit("bb_face", "#EEF3F8", 0.8), "y")
    for x in (-0.9, -0.3, 0.3, 0.9):
        cyl("spot", 0.07, 0.14, (x, 0.75, 2.2), st, seg=10, rot=(-40, 0, 0))
    box("podium", (0.4, 0.3, 0.55), (0.6, -0.1, 0.3), w)
    return {"billboard": face}


def led_wall():
    st = C.steel()
    for x in (-0.9, 0.9):
        box("leg", (0.08, 0.08, 0.9), (x, 0, 0), st)
    box("frame", (2.0, 0.12, 1.15), (0, 0, 0.85), C.white())
    C.tag(box("frame_led", (2.04, 0.13, 0.03), (0, 0, 2.0), emit("city_led", "#F4F6F8", 0.9)), mask=True)
    face = plane("led_face", 1.9, 1.05, (0, -0.061, 1.425), emit("bb_face", "#EEF3F8", 0.8), "y")
    return {"billboard": face}


def flags():
    st = C.steel()
    for i, x in enumerate((-0.6, 0.0, 0.6)):
        cyl("pole", 0.025, 1.8, (x, 0, 0), st, seg=8)
        f = box("flag", (0.03, 0.5, 0.32), (x, 0.26, 1.42), C.neutral("flag", "#F4F5F7", "soft"))
        C.tag(f, mask=True)
    return {}


def sculpture_ring():
    C.rprism("base", 0.5, 0.1, 0.0, 0.2, C.white())
    r = cyl("ring", 0.7, 0.12, (0, 0, 0.95), C.neutral("gold", "#F2C06B", "metal"), seg=40)
    r.rotation_euler = (math.radians(90), 0, math.radians(45))
    rin = cyl("ring_in", 0.55, 0.14, (0, 0, 0.95), C.neutral("gold", "#F2C06B", "metal"), seg=40)
    rin.rotation_euler = (math.radians(90), 0, math.radians(45))
    return {}


def sculpture_arc():
    a = poly_prism("arc", arch_pts(1.2, 1.5, 0.16, 20), 0.18, (0, 0, 0.0), C.neutral("gold", "#F2C06B", "metal"), axis="y")
    a.rotation_euler = (0, 0, math.radians(45))
    box("base", (0.4, 0.4, 0.06), (0, 0, 0), C.white())
    return {}


def info_kiosk():
    body, scr = V.kiosk((0, 0), facing="x", accent="#F2C06B", name="info")
    return {}


# ---------------------------------------------------------- street extras ---
def smart_bin():
    C.rprism("bin", 0.16, 0.06, 0.0, 0.5, C.white())
    C.tag(box("bin_led", (0.33, 0.33, 0.02), (0, 0, 0.46), emit("city_led", "#F4F6F8", 0.9)), mask=True)
    box("slot", (0.2, 0.02, 0.06), (0, -0.161, 0.38), C.neutral("graphite", "#2C3038"))
    return {}


def bike_rack():
    st = C.steel()
    for i in range(4):
        a = poly_prism("hoop", arch_pts(0.3, 0.38, 0.03, 10), 0.03, (0, -0.45 + i * 0.3, 0), st, axis="x")
    return {}


def ev_charger():
    C.rprism("charger", 0.12, 0.04, 0.0, 0.75, C.white())
    C.tag(C.face_plane("L", 0, 0, 0.1, 0.1, None) if False else box("charger_led", (0.03, 0.2, 0.3), (0.13, 0, 0.35), emit("city_led", "#F4F6F8", 0.9)), mask=True)
    plane("charger_screen", 0.16, 0.12, (0.121, 0, 0.6), emit("bb_face", "#EEF3F8", 0.8), "x")
    return {}


def wayfinding():
    box("totem", (0.18, 0.4, 1.3), (0, 0, 0), C.white())
    face = plane("way_face", 0.34, 0.9, (0.091, 0, 0.75), emit("holo", "#EAF2FA", 1.1), "x")
    C.tag(box("totem_led", (0.19, 0.41, 0.03), (0, 0, 1.28), emit("city_led", "#F4F6F8", 0.9)), mask=True)
    return {"sign": face}


def bollard_light():
    cyl("b", 0.08, 0.5, (0, 0, 0), C.white(), seg=16)
    C.tag(cyl("b_l", 0.082, 0.06, (0, 0, 0.42), emit("bol_glow", "#FFE3B8", 3.0), seg=16), light=True)
    return {}


def planter_big():
    C.rprism("pl", 0.5, 0.12, 0.0, 0.4, C.white())
    box("soil", (0.92, 0.92, 0.02), (0, 0, 0.4), vt.toon("hedge", "#5E8F4A", kind="foliage"))
    for (x, y, r) in ((-0.2, -0.15, 0.28), (0.22, 0.18, 0.24), (0.15, -0.25, 0.2)):
        sphere("bush", r, (x, y, 0.5), vt.toon("leafA", "#6FA35A", kind="foliage"), seg=10, rings=7)
    return {}


def street_lamp_twin():
    st = C.white()
    cyl("pole", 0.04, 2.0, (0, 0, 0), st, seg=12, r2=0.025)
    for s in (-1, 1):
        box("arm", (0.5, 0.05, 0.04), (s * 0.25, 0, 2.0), st)
        C.tag(box("head", (0.3, 0.12, 0.03), (s * 0.45, 0, 1.97), emit("lamp_led", "#FFE9C4", 3.0)), light=True)
    return {}


# --------------------------------------------------------------- waterfront ---
def pier():
    """1 cell long pier along X (model units 4), deck at z=0.1, posts down to water."""
    d = C.neutral("deck", "#D3B48F")
    box("deck", (4.0, 1.0, 0.08), (0, 0, 0.06), d)
    for x in (-1.8, -0.6, 0.6, 1.8):
        for y in (-0.45, 0.45):
            cyl("post", 0.06, 0.3, (x, y, -0.2), C.steel(), seg=8)
    for x in (-1.9, 1.9):
        C.tag(cyl("pier_light", 0.04, 0.4, (x, -0.45, 0.14), emit("bol_glow", "#FFE3B8", 3.0), seg=8), light=True)
    return {}


def marina():
    d = C.neutral("deck", "#E3DCCF")
    box("spine", (4.0, 0.5, 0.06), (0, 0, 0.04), d)
    for x in (-1.5, -0.5, 0.5, 1.5):
        box("finger", (0.18, 1.2, 0.05), (x, 0.85, 0.04), d)
        cyl("cleat", 0.04, 0.12, (x, 1.4, 0.09), C.steel(), seg=8)
    return {}


def boardwalk():
    box("walk", (4.0, 1.4, 0.1), (0, 0, 0), C.neutral("deck", "#D3B48F"))
    for x in (-1.5, 0.0, 1.5):
        P.bench("bench", (x, 0.45), w=0.9, facing="y", wood="#C9A27A")
    rail = bpy.data.materials.new("rail_glass")
    rail.use_nodes = True
    box("rail", (4.0, 0.03, 0.3), (0, -0.68, 0.1), rail)
    return {}


# ------------------------------------------------------------- silhouettes ---
def silhouette(color, pose):
    def run():
        if pose == "walk":
            PR.walker if hasattr(PR, "walker") else None
        V.person("p", (0, 0), rot=30, color=color, h=1.5, pose="stand")
        return {}
    return run


def main():
    for style, vs in VARIANTS.items():
        for v, (g, f) in vs.items():
            mk(f"{style}__ground__{v}", g, "styles")
            mk(f"{style}__floor__{v}", f, "styles")
    for name, fn in (("roof__solar", roof_solar), ("roof__pool", roof_pool), ("topper__crown", topper_crown),
                     ("topper__halo", topper_halo), ("topper__spires", topper_spires), ("topper__wind", topper_wind)):
        mk(name, fn, "styles")
    mk("skybridge__span", skybridge(1.4), "styles")      # 0.35 cell: between neighbouring blocks
    mk("skybridge__long", skybridge(5.1), "styles")      # 1.275 cell: across a road cell
    civic = {
        "plaza__fountain": fountain, "plaza__stage": stage, "plaza__led_wall": led_wall, "plaza__flags": flags,
        "plaza__sculpture_ring": sculpture_ring, "plaza__sculpture_arc": sculpture_arc, "plaza__info_kiosk": info_kiosk,
        "street__smart_bin": smart_bin, "street__bike_rack": bike_rack, "street__ev_charger": ev_charger,
        "street__wayfinding": wayfinding, "street__bollard_light": bollard_light, "street__planter_big": planter_big,
        "street__lamp_twin": street_lamp_twin, "street__bus_stop": PR.bus_stop, "street__bench": PR.bench,
        "street__holo_billboard": PR.holo_billboard, "street__pad_ring": PR.pad_ring,
        "water__pier": pier, "water__marina": marina, "water__boardwalk": boardwalk,
        "water__hoverboat": PR.hoverboat, "water__yacht": lambda: PR.boat("yacht"), "water__water_taxi": lambda: PR.boat("taxi"),
        "people__silhouette_navy": silhouette("#3B4352", "stand"), "people__silhouette_stone": silhouette("#C9C2B5", "stand"),
        "people__silhouette_teal": silhouette("#5F8F8A", "stand"), "people__silhouette_gold": silhouette("#F2C06B", "stand"),
        "flyer__pod_white": lambda: PR.flyer("#F1F2F4", "f", "s"), "flyer__pod_graphite": lambda: PR.flyer("#3A3F48", "f", "s"),
        "flyer__pod_silver_l": lambda: PR.flyer("#B9C0C8", "f", "l"), "flyer__pod_navy_l": lambda: PR.flyer("#2E4466", "f", "l"),
        "flyer__drone": PR.drone,
    }
    for name, fn in civic.items():
        mk(name, fn, "civic")
    # export per pack + report
    rp = os.path.join(HERE, "library-report.json")
    report = json.load(open(rp)) if os.path.exists(rp) else {}
    report = {k: v for k, v in report.items() if v.get("category") not in ("styles", "civic")}
    for cat in ("styles", "civic"):
        bpy.ops.object.select_all(action="DESELECT")
        for o in K.KIT.objects:
            if CAT.get(o.name) == cat:
                o.select_set(True)
                for m in o.data.materials:
                    if m:
                        m.use_backface_culling = True
        path = os.path.join(ROOT, "public", "city3d", f"library-{cat}.raw.glb")
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                                  export_lights=False, export_cameras=False, export_materials="EXPORT", export_texcoords=True)
        print(f"[proc] exported {cat} -> {path}")
    for o in K.KIT.objects:
        if o.name not in CAT:
            continue
        import numpy as np
        co = np.empty(len(o.data.vertices) * 3, dtype=np.float32)
        o.data.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        lo, hi = co.min(0), co.max(0)
        report[o.name] = {"category": CAT[o.name], "source": "procedural/vibe-tribe", "file": "art/library/procedural.py",
                          "tris": K.REPORT[o.name]["tris"], "size": [round(float(hi[0] - lo[0]), 4), round(float(hi[2] - lo[2]), 4), round(float(hi[1] - lo[1]), 4)],
                          "origin": "centre" if o.name.startswith(("flyer__", "skybridge__")) else "foot", "materials": K.REPORT[o.name]["materials"]}
    json.dump(report, open(rp, "w"), indent=2)
    print(f"[proc] {len(CAT)} procedural assets")


main()
