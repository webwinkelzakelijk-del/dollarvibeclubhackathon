"""T-2 — storefront + interior kit for the terrace mall, copied from Kevin's reference
(21-kevin-terrace-mall.jpg), in the 3D city's own pipeline and material language.
  blender -b --factory-startup -P art/blender/storefronts/storefronts.py
  node art/storefronts/pack.mjs          (optimise -> library-storefronts.glb / library-interiors.glb + manifest)

Reuses art/blender/city3d/kit.py (gltf look, contract materials, build() = join + 1/4 scale), so
the units are city3d units (1 = 1 cell), Y up, materials Sign_Face (0..1 UVs, the brand sign goes on
at runtime), Glass, Brand_Primary / Brand_Accent (tinted at runtime), LED_Brand, Windows_Lit and
neutral M_* / E_* materials. Modelled at 4 units per cell (build() scales by 1/4).

Frames (glTF, after export): FACADE / GLASS / SHUTTER nodes have their origin at the centre of the
shopfront line on the floor, front facing +Z (Blender -Y), the unit extending back to -Z.
INTERIOR props: origin = foot centre, front facing +Z.
Storefront heights follow src/lib/terraces.ts: total 1.02 (opening 0.72, fascia band 0.30).
"""
import os, sys, math, json
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "art", "blender", "city3d"))
sys.path.insert(0, os.path.join(ROOT, "art", "blender"))
import kit as K  # gltf look + SEM contract materials + build()
import bpy
from vt_scene import box, cyl, plane, sphere, gltf_mat

SEM = K.SEM
CAT = {}

# ------------------------------------------------------------------ dimensions (model units = 4/cell)
HT = (0.72 + 0.30) * 4   # facade height = terraces.ts unitHeight + fasciaHeight
HG = 0.72 * 4             # top of the opening / glass (unitHeight)
PIL = 0.28         # pilaster width
DEPTH = 0.30       # facade wall thickness (pilasters + header)
WIDTHS = {"n": 4.8, "m": 6.4, "w": 9.6}   # narrow 1.2, normal 1.6, wide anchor 2.4 cells

CHAR = gltf_mat("M_mall_charcoal", "#262A31", "stone")
CHAR2 = gltf_mat("M_mall_charcoal_dark", "#1D2026", "stone")
REVEAL = gltf_mat("M_mall_reveal", "#3A3F48", "stone")
MULL = gltf_mat("M_mall_mullion", "#14171C", "metal")
CHROME = gltf_mat("M_chrome", "#B9C0C8", "metal")
WOOD = gltf_mat("M_wood_warm", "#B68D4D", "prop")
WHITE = gltf_mat("M_fixture_white", "#F1F1EE", "prop")
SLATE = gltf_mat("M_slate", "#566675", "stone")
SKIN = gltf_mat("M_form", "#E9E4DA", "prop")
DARK = gltf_mat("M_fixture_dark", "#22262D", "prop")
PLANT = gltf_mat("M_leaf", "#3DBA63", "foliage")
PLANT2 = gltf_mat("M_leaf_dark", "#2C8A4C", "foliage")
POT = gltf_mat("M_pot", "#E8E5DF", "stone")
WARM = gltf_mat("E_mall_warm", "#FFE2B0", "prop", emission="#FFE2B0", strength=2.2)
SCREEN = gltf_mat("E_mall_screen", "#72C6BD", "prop", emission="#72C6BD", strength=1.6)
GARMENTS = [gltf_mat(f"M_garment_{i}", c, "soft") for i, c in enumerate(("#F4F1E9", "#2F5FB3", "#9B2F38", "#22262D", "#C9A27A", "#3C7D5A"))]
BP, BA, LED, GLASS, SIGN = SEM["Brand_Primary"], SEM["Brand_Accent"], SEM["LED_Brand"], SEM["Glass"], SEM["Sign_Face"]


def mk(name, fn, cat, kind="part"):
    ob = K.build(name, fn, kind)
    CAT[name] = cat
    return ob


# ------------------------------------------------------------------ facades
def facade(w):
    """Dark charcoal wall with pilasters, header with a framed sign panel (Sign_Face), reveal + warm soffit."""
    def run():
        for s in (-1, 1):
            box("pil", (PIL, DEPTH, HT), (s * (w / 2 - PIL / 2), DEPTH / 2, 0), CHAR)
        box("header", (w - 2 * PIL, DEPTH, HT - HG), (0, DEPTH / 2, HG), CHAR2)
        box("cap", (w + 0.04, DEPTH + 0.06, 0.06), (0, DEPTH / 2, HT), CHAR2)
        # reveal (recess) lining + warm soffit light line
        for s in (-1, 1):
            box("reveal", (0.04, 0.22, HG), (s * (w / 2 - PIL - 0.02), DEPTH + 0.1, 0), REVEAL)
        box("soffit", (w - 2 * PIL, 0.26, 0.05), (0, DEPTH + 0.11, HG - 0.05), REVEAL)
        box("soffit_light", (w - 2 * PIL - 0.1, 0.06, 0.02), (0, DEPTH + 0.02, HG - 0.07), WARM)
        # sign panel: dark frame box + Sign_Face quad in front (0..1 UVs)
        sw, sh = w - 2 * PIL - 0.12, (HT - HG) * 0.82
        box("sign_frame", (sw + 0.06, 0.08, sh + 0.06), (0, -0.04, HG + (HT - HG - sh) / 2 - 0.03), DARK)
        sign = plane("sign", sw, sh, (0, -0.085, HG + (HT - HG) / 2), SIGN, facing="y")
        # LED underline (brand) under the sign
        box("sign_led", (sw, 0.05, 0.035), (0, -0.05, HG + (HT - HG - sh) / 2 - 0.07), LED)
        # threshold
        box("threshold", (w - 2 * PIL, 0.5, 0.012), (0, 0.05, 0), SLATE)
        return {"sign": sign}
    return run


def glazing(w):
    """Full-height glass shopfront, slim black mullions, sill, centre door with a brand push bar."""
    def run():
        inner = w - 2 * PIL
        y = DEPTH + 0.18
        box("sill", (inner, 0.08, 0.07), (0, y, 0), MULL)
        g = plane("glass", inner, HG - 0.07, (0, y + 0.01, 0.07 + (HG - 0.07) / 2), GLASS, facing="y")
        bays = max(2, round(inner / 1.1))
        for i in range(bays + 1):
            x = -inner / 2 + inner * i / bays
            box("mull", (0.05, 0.06, HG - 0.07), (x, y, 0.07), MULL)
        box("transom", (inner, 0.06, 0.05), (0, y, HG * 0.78), MULL)
        for s in (-1, 1):
            box("door_frame", (0.04, 0.06, HG * 0.78 - 0.07), (s * 0.55, y - 0.01, 0.07), MULL)
            box("push_bar", (0.03, 0.05, 0.5), (s * 0.12, y - 0.05, 0.8), BA)
        return {}
    return run


def shutter(w):
    def run():
        inner = w - 2 * PIL
        y = DEPTH + 0.1
        box("shutter_box", (inner, 0.2, 0.18), (0, y, HG - 0.18), DARK)
        for i in range(22):
            z = 0.05 + i * (HG - 0.26) / 22
            box("slat", (inner, 0.05, (HG - 0.26) / 22 - 0.015), (0, y, z), gltf_mat("M_shutter", "#3A4049", "metal"))
        box("handle", (0.5, 0.06, 0.04), (0, y - 0.05, 0.2), CHROME)
        return {}
    return run


def blade_sign():
    """Projecting sign (like the reference's CLINIC): bracket + a box with Sign_Face on both sides."""
    def run():
        box("bracket", (0.06, 1.0, 0.06), (0, 0.5 - 1.0, 0.7), MULL)
        box("blade", (0.08, 0.72, 0.72), (0, -0.62, 0), DARK)
        a = plane("sign", 0.68, 0.68, (0.045, -0.62, 0.36), SIGN, facing="x")
        b = plane("sign_back", 0.68, 0.68, (-0.045, -0.62, 0.36), SIGN, facing="x")
        b.rotation_euler = (0, 0, math.pi)
        return {"sign": a}
    return run


def totem_sign():
    """Free-standing sign: dark pillar with a framed Sign_Face panel."""
    def run():
        box("base", (0.5, 0.3, 0.06), (0, 0, 0), DARK)
        box("pillar", (0.4, 0.2, 1.6), (0, 0, 0.06), CHAR)
        s = plane("sign", 0.34, 1.0, (0, -0.105, 0.95), SIGN, facing="y")
        box("led", (0.4, 0.22, 0.04), (0, 0, 1.66), LED)
        return {"sign": s}
    return run


# ------------------------------------------------------------------ interiors: retail (+ shared)
def clothes_rack():
    def run():
        for s in (-1, 1):
            cyl("leg", 0.03, 0.9, (s * 0.7, 0, 0), CHROME, seg=6)
            box("foot", (0.06, 0.4, 0.03), (s * 0.7, 0, 0), CHROME)
        cyl("rail", 0.025, 1.46, (-0.73, 0, 0.88), CHROME, seg=6, rot=(0, 90, 0))
        for i in range(9):
            m = BP if i % 4 == 0 else BA if i % 4 == 2 else GARMENTS[i % len(GARMENTS)]
            box("garment", (0.11, 0.34, 0.6), (-0.6 + i * 0.15, 0, 0.26), m)
        return {}
    return run


def display_table():
    def run():
        box("top", (1.2, 0.7, 0.06), (0, 0, 0.5), WOOD)
        for sx in (-1, 1):
            for sy in (-1, 1):
                box("leg", (0.06, 0.06, 0.5), (sx * 0.54, sy * 0.29, 0), DARK)
        for i, m in enumerate((GARMENTS[0], BP, GARMENTS[3], BA, GARMENTS[1])):
            box("fold", (0.2, 0.26, 0.05 + 0.02 * (i % 2)), (-0.44 + i * 0.22, 0.05 * (i % 2), 0.56), m)
            box("fold2", (0.2, 0.26, 0.05), (-0.44 + i * 0.22, 0.05 * (i % 2), 0.61 + 0.02 * (i % 2)), m)
        return {}
    return run


def wall_shelf():
    def run():
        box("back", (1.4, 0.1, 1.7), (0, 0.2, 0), WHITE)
        for k in range(4):
            box("shelf", (1.4, 0.36, 0.04), (0, 0.04, 0.1 + k * 0.42), WHITE)
            for i in range(6):
                m = (BP, GARMENTS[3], BA, GARMENTS[0], GARMENTS[1], WOOD)[(i + k) % 6]
                box("item", (0.16, 0.24, 0.24 + 0.06 * ((i + k) % 3)), (-0.55 + i * 0.22, 0.05, 0.14 + k * 0.42), m)
        box("light", (1.3, 0.04, 0.03), (0, 0.12, 1.68), WARM)
        return {}
    return run


def mannequin():
    def run():
        box("base", (0.34, 0.34, 0.04), (0, 0, 0), DARK)
        cyl("pole", 0.025, 0.55, (0, 0, 0.04), CHROME, seg=6)
        cyl("dress", 0.3, 0.6, (0, 0, 0.42), BP, seg=10, r2=0.12)
        cyl("torso", 0.12, 0.32, (0, 0, 1.0), SKIN, seg=10, r2=0.1)
        sphere("head", 0.09, (0, 0, 1.42), SKIN, seg=10, rings=6)
        return {}
    return run


def counter():
    def run():
        box("body", (1.4, 0.55, 0.9), (0, 0, 0), WHITE)
        box("front", (1.42, 0.04, 0.6), (0, -0.29, 0.15), BP)
        box("top", (1.5, 0.62, 0.05), (0, 0, 0.9), DARK)
        box("screen", (0.36, 0.05, 0.26), (0.3, 0.05, 0.95), SCREEN)
        box("stand", (0.06, 0.06, 0.08), (0.3, 0.07, 0.95), DARK)
        box("bag_display", (0.3, 0.2, 0.2), (-0.4, 0.05, 0.95), BA)
        return {}
    return run


def plant():
    def run():
        cyl("pot", 0.2, 0.34, (0, 0, 0), POT, seg=10, r2=0.24)
        sphere("leaves", 0.36, (0, 0, 0.66), PLANT, seg=10, rings=6, scale=(1, 1, 1.25))
        sphere("leaves2", 0.24, (0.12, -0.08, 0.98), PLANT2, seg=8, rings=5)
        return {}
    return run


def poster():
    def run():
        box("frame", (0.62, 0.05, 0.9), (0, 0, 0), DARK)
        box("print", (0.54, 0.02, 0.82), (0, -0.03, 0.04), LED)
        return {}
    return run


# ------------------------------------------------------------------ interiors: other categories
CHAIR = gltf_mat("M_chair_dark", "#2A2F38", "soft")
STEEL = gltf_mat("M_steel", "#8A98A8", "metal")
RUBBER = gltf_mat("M_rubber", "#1A1D22", "soft")
BOOKS = [gltf_mat(f"M_book_{i}", c, "prop") for i, c in enumerate(("#9B2F38", "#2F5FB3", "#C9A27A", "#3C7D5A", "#F2C06B", "#22262D"))]
CAR = gltf_mat("M_car_paint", "#E9ECEF", "metal")


def chair(x, y, rot=0, m=None):
    m = m or CHAIR
    box("seat", (0.34, 0.34, 0.06), (x, y, 0.4), m, rot_z=rot)
    box("back", (0.34, 0.05, 0.36), (x + 0.15 * math.sin(math.radians(rot)), y + 0.15 * math.cos(math.radians(rot)), 0.46), m, rot_z=rot)
    cyl("leg", 0.025, 0.4, (x, y, 0), STEEL, seg=6)


def cafe_counter():
    def run():
        box("body", (1.6, 0.6, 0.9), (0, 0, 0), WOOD)
        box("front", (1.62, 0.04, 0.5), (0, -0.31, 0.2), BP)
        box("top", (1.7, 0.66, 0.05), (0, 0, 0.9), WHITE)
        box("machine", (0.36, 0.3, 0.34), (-0.45, 0.1, 0.95), STEEL)
        box("cups", (0.3, 0.2, 0.12), (0.1, 0.1, 0.95), WHITE)
        box("case", (0.5, 0.36, 0.26), (0.5, 0, 0.95), GLASS)
        box("menu", (1.4, 0.05, 0.6), (0, 0.4, 1.35), DARK)
        box("menu_face", (1.3, 0.02, 0.5), (0, 0.37, 1.4), SCREEN)
        return {}
    return run


def cafe_set():
    def run():
        cyl("top", 0.32, 0.04, (0, 0, 0.72), WHITE, seg=14)
        cyl("stem", 0.03, 0.72, (0, 0, 0), DARK, seg=6)
        cyl("foot", 0.2, 0.03, (0, 0, 0), DARK, seg=10)
        chair(-0.5, 0, 90, BA)
        chair(0.5, 0, -90, BA)
        return {}
    return run


def vending():
    def run():
        box("body", (0.7, 0.6, 1.7), (0, 0, 0), BP)
        box("window", (0.42, 0.04, 1.1), (-0.08, -0.31, 0.45), SCREEN)
        for k in range(4):
            box("row", (0.4, 0.02, 0.02), (-0.08, -0.33, 0.55 + k * 0.25), WHITE)
        box("panel", (0.14, 0.04, 0.5), (0.22, -0.31, 0.9), DARK)
        return {}
    return run


def desk_monitors():
    def run():
        box("top", (1.4, 0.7, 0.05), (0, 0, 0.72), WHITE)
        for sx in (-1, 1):
            box("leg", (0.05, 0.6, 0.72), (sx * 0.64, 0, 0), DARK)
        for x in (-0.36, 0.36):
            box("screen", (0.56, 0.04, 0.34), (x, 0.18, 0.86), DARK)
            box("glow", (0.5, 0.01, 0.28), (x, 0.155, 0.89), SCREEN if x < 0 else LED)
            box("stand", (0.06, 0.06, 0.14), (x, 0.2, 0.77), DARK)
        box("keyboard", (0.4, 0.14, 0.02), (0, -0.12, 0.77), DARK)
        chair(-0.3, -0.62, 0)
        chair(0.4, -0.62, 0)
        return {}
    return run


def meeting_table():
    def run():
        box("top", (1.8, 0.9, 0.05), (0, 0, 0.72), WOOD)
        box("base", (0.9, 0.3, 0.72), (0, 0, 0), DARK)
        for x in (-0.6, 0.0, 0.6):
            chair(x, -0.75, 0)
            chair(x, 0.75, 180)
        box("screen_bar", (0.3, 0.2, 0.04), (0, 0, 0.77), SCREEN)
        return {}
    return run


def display_wall():
    """Tech/gaming: a wall of screens over a low counter."""
    def run():
        box("back", (1.8, 0.12, 1.7), (0, 0.2, 0), DARK)
        for r in range(2):
            for c in range(3):
                box("screen", (0.52, 0.03, 0.32), (-0.58 + c * 0.58, 0.13, 0.7 + r * 0.42), LED if (r + c) % 2 else SCREEN)
        box("counter", (1.8, 0.45, 0.5), (0, -0.1, 0), WHITE)
        box("counter_led", (1.8, 0.03, 0.04), (0, -0.34, 0.46), LED)
        for x in (-0.5, 0.1, 0.6):
            box("device", (0.26, 0.18, 0.03), (x, -0.1, 0.5), DARK)
        return {}
    return run


def server_rack():
    def run():
        box("body", (0.6, 0.7, 1.7), (0, 0, 0), DARK)
        for k in range(8):
            box("unit", (0.5, 0.02, 0.06), (0, -0.36, 0.15 + k * 0.18), LED if k % 3 == 0 else SCREEN)
        return {}
    return run


def gaming_chair():
    def run():
        box("seat", (0.5, 0.5, 0.12), (0, 0, 0.42), RUBBER)
        box("back", (0.5, 0.12, 0.8), (0, 0.22, 0.52), RUBBER)
        box("stripe", (0.12, 0.13, 0.7), (0, 0.22, 0.56), BP)
        cyl("post", 0.04, 0.4, (0, 0, 0), STEEL, seg=6)
        cyl("base", 0.3, 0.04, (0, 0, 0), RUBBER, seg=5)
        return {}
    return run


def camera_rig():
    def run():
        for a in (0, 120, 240):
            r = math.radians(a)
            box("tripod_leg", (0.04, 0.04, 1.3), (0.18 * math.cos(r), 0.18 * math.sin(r), 0), DARK)
        box("camera", (0.3, 0.42, 0.24), (0, 0, 1.3), DARK)
        cyl("lens", 0.08, 0.22, (0, -0.21, 1.42), DARK, seg=10, rot=(90, 0, 0))
        box("tally", (0.08, 0.04, 0.06), (0, -0.2, 1.56), LED)
        return {}
    return run


def softbox():
    def run():
        cyl("stand", 0.025, 1.6, (0, 0, 0), DARK, seg=6)
        for a in (0, 120, 240):
            r = math.radians(a)
            box("foot", (0.04, 0.4, 0.03), (0.15 * math.cos(r), 0.15 * math.sin(r), 0), DARK, rot_z=a)
        box("box", (0.7, 0.3, 0.5), (0, 0, 1.4), DARK)
        box("diffuser", (0.64, 0.02, 0.44), (0, -0.16, 1.43), WARM)
        return {}
    return run


def weight_rack():
    def run():
        for sx in (-1, 1):
            box("upright", (0.08, 0.08, 1.8), (sx * 0.7, 0, 0), STEEL)
        box("bar_top", (1.5, 0.08, 0.06), (0, 0, 1.8), STEEL)
        cyl("bar", 0.025, 1.7, (-0.85, -0.05, 1.2), STEEL, seg=6, rot=(0, 90, 0))
        for sx in (-1, 1):
            cyl("plate", 0.22, 0.08, (sx * 0.62, -0.05, 1.2), RUBBER, seg=12, rot=(0, 90, 0))
        box("dumbbells", (1.3, 0.3, 0.06), (0, -0.4, 0.35), STEEL)
        for i in range(6):
            cyl("db", 0.07, 0.24, (-0.55 + i * 0.22, -0.4, 0.41), BP if i % 2 else RUBBER, seg=8, rot=(90, 0, 0))
        return {}
    return run


def treadmill():
    def run():
        box("deck", (0.7, 1.6, 0.18), (0, 0, 0), RUBBER)
        box("belt", (0.56, 1.4, 0.02), (0, 0.05, 0.18), DARK)
        for sx in (-1, 1):
            box("arm", (0.05, 0.05, 1.1), (sx * 0.3, -0.72, 0.18), STEEL)
        box("console", (0.7, 0.2, 0.3), (0, -0.74, 1.2), DARK)
        box("display", (0.4, 0.02, 0.18), (0, -0.85, 1.26), SCREEN)
        box("rail_brand", (0.7, 0.06, 0.05), (0, -0.74, 1.05), BP)
        return {}
    return run


def gym_bench():
    def run():
        box("pad", (0.36, 1.3, 0.12), (0, 0, 0.42), BP)
        for y in (-0.5, 0.5):
            box("leg", (0.3, 0.08, 0.42), (0, y, 0), STEEL)
        return {}
    return run


def rower():
    def run():
        box("rail", (0.16, 2.0, 0.08), (0, 0, 0.25), STEEL)
        box("seat", (0.3, 0.3, 0.08), (0, 0.3, 0.33), RUBBER)
        cyl("flywheel", 0.3, 0.2, (0, -0.9, 0.1), DARK, seg=14, rot=(0, 90, 0))
        box("monitor", (0.24, 0.04, 0.18), (0, -0.7, 0.8), SCREEN)
        return {}
    return run


def bookshelf():
    def run():
        box("case", (1.4, 0.4, 1.9), (0, 0.05, 0), WOOD)
        for k in range(5):
            box("shelf", (1.3, 0.36, 0.03), (0, 0.0, 0.08 + k * 0.36), gltf_mat("M_wood_dark", "#7A5A3A", "prop"))
            for i in range(9):
                box("book", (0.12, 0.26, 0.24 + 0.05 * ((i + k) % 3)), (-0.56 + i * 0.14, -0.02, 0.11 + k * 0.36), BOOKS[(i + 2 * k) % len(BOOKS)])
        return {}
    return run


def reading_table():
    def run():
        box("top", (1.3, 0.7, 0.05), (0, 0, 0.72), WOOD)
        for sx in (-1, 1):
            for sy in (-1, 1):
                box("leg", (0.06, 0.06, 0.72), (sx * 0.58, sy * 0.28, 0), gltf_mat("M_wood_dark", "#7A5A3A", "prop"))
        box("lamp", (0.08, 0.08, 0.3), (0.4, 0.1, 0.77), DARK)
        box("lamp_head", (0.24, 0.16, 0.06), (0.4, 0.05, 1.05), WARM)
        for x in (-0.3, 0.1):
            box("book_open", (0.3, 0.22, 0.02), (x, -0.08, 0.77), WHITE)
        chair(-0.3, -0.6, 0, gltf_mat("M_wood_dark", "#7A5A3A", "prop"))
        chair(0.3, 0.6, 180, gltf_mat("M_wood_dark", "#7A5A3A", "prop"))
        return {}
    return run


def sofa():
    def run():
        box("base", (1.8, 0.8, 0.4), (0, 0, 0.05), BP)
        box("back", (1.8, 0.22, 0.45), (0, 0.29, 0.45), BP)
        for sx in (-1, 1):
            box("arm", (0.2, 0.8, 0.3), (sx * 0.8, 0, 0.45), BP)
        for x in (-0.45, 0.45):
            box("cushion", (0.8, 0.6, 0.12), (x, -0.06, 0.45), BA)
        return {}
    return run


def armchair():
    def run():
        box("base", (0.8, 0.8, 0.4), (0, 0, 0.05), BA)
        box("back", (0.8, 0.2, 0.45), (0, 0.3, 0.45), BA)
        for sx in (-1, 1):
            box("arm", (0.16, 0.8, 0.26), (sx * 0.32, 0, 0.45), BA)
        return {}
    return run


def coffee_table():
    def run():
        box("top", (1.0, 0.6, 0.06), (0, 0, 0.38), WOOD)
        box("base", (0.8, 0.4, 0.38), (0, 0, 0), DARK)
        box("tray", (0.3, 0.2, 0.04), (0.2, 0, 0.44), BP)
        return {}
    return run


def arcade_cabinet():
    def run():
        box("body", (0.7, 0.75, 1.75), (0, 0, 0), DARK)
        box("side_l", (0.04, 0.78, 1.78), (-0.36, 0, 0), BP)
        box("side_r", (0.04, 0.78, 1.78), (0.36, 0, 0), BP)
        box("screen", (0.55, 0.04, 0.45), (0, -0.39, 1.0), SCREEN)
        box("panel", (0.64, 0.3, 0.06), (0, -0.4, 0.85), BA)
        box("marquee", (0.64, 0.04, 0.2), (0, -0.39, 1.55), LED)
        return {}
    return run


def prize_machine():
    def run():
        box("base", (0.8, 0.8, 0.9), (0, 0, 0), BP)
        box("glass", (0.76, 0.76, 0.8), (0, 0, 0.9), GLASS)
        for i in range(6):
            sphere("prize", 0.09, (-0.2 + (i % 3) * 0.2, -0.1 + (i // 3) * 0.2, 1.0), (BA, LED, WHITE)[i % 3], seg=8, rings=5)
        box("top", (0.84, 0.84, 0.12), (0, 0, 1.7), DARK)
        box("sign", (0.7, 0.04, 0.1), (0, -0.43, 1.72), LED)
        return {}
    return run


def clinic_counter():
    def run():
        box("body", (1.8, 0.6, 0.95), (0, 0, 0), WHITE)
        box("band", (1.82, 0.04, 0.12), (0, -0.31, 0.6), BP)
        box("top", (1.9, 0.66, 0.05), (0, 0, 0.95), gltf_mat("M_clinic_top", "#DDE7EA", "prop"))
        box("screen", (0.4, 0.04, 0.28), (0.4, 0.1, 1.0), SCREEN)
        box("cross", (0.3, 0.04, 0.1), (-0.5, -0.32, 0.3), LED)
        box("cross2", (0.1, 0.04, 0.3), (-0.5, -0.32, 0.2), LED)
        return {}
    return run


def waiting_chairs():
    def run():
        box("beam", (1.8, 0.1, 0.06), (0, 0, 0.36), STEEL)
        for x in (-0.66, -0.22, 0.22, 0.66):
            box("seat", (0.4, 0.4, 0.06), (x, 0, 0.42), BA)
            box("back", (0.4, 0.06, 0.4), (x, 0.18, 0.48), BA)
        for x in (-0.8, 0.8):
            box("leg", (0.06, 0.3, 0.36), (x, 0, 0), STEEL)
        return {}
    return run


def car_plinth():
    """Showroom: a car on a turntable plinth."""
    def run():
        cyl("plinth", 1.1, 0.12, (0, 0, 0), WHITE, seg=24)
        cyl("ring", 1.12, 0.03, (0, 0, 0.12), LED, seg=24)
        box("body", (0.9, 1.9, 0.38), (0, 0, 0.28), BP)
        box("cabin", (0.8, 0.95, 0.3), (0, 0.1, 0.66), GLASS)
        for sx in (-1, 1):
            for sy in (-0.62, 0.62):
                cyl("wheel", 0.18, 0.14, (sx * 0.44, sy, 0.3), RUBBER, seg=10, rot=(0, 90, 0))
        box("lights", (0.8, 0.04, 0.06), (0, -0.96, 0.5), WARM)
        return {}
    return run


# ------------------------------------------------------------------ props for the 10 brief stores
CORK = gltf_mat("M_cork", "#B98A5E", "prop")
WHITEBOARD = gltf_mat("M_whiteboard", "#F6F6F3", "prop")
STONE = gltf_mat("M_stone_pale", "#E3DED4", "stone")
CARDS = [gltf_mat(f"M_card_{i}", c, "prop") for i, c in enumerate(("#F2C06B", "#72C6BD", "#E8604C", "#F4F1E9", "#7C5CFF"))]
PAINT = [gltf_mat(f"M_paint_{i}", c, "prop") for i, c in enumerate(("#E8A27C", "#7FB3A6", "#F2D49B", "#5E8F6E", "#C9784F"))]


def ring_light():
    def run():
        cyl("stand", 0.025, 1.3, (0, 0, 0), DARK, seg=6)
        for a in (0, 120, 240):
            r = math.radians(a)
            box("foot", (0.04, 0.36, 0.03), (0.13 * math.cos(r), 0.13 * math.sin(r), 0), DARK, rot_z=a)
        bpy.ops.mesh.primitive_torus_add(major_radius=0.32, minor_radius=0.04, major_segments=20, minor_segments=6, location=(0, 0, 1.6), rotation=(math.pi / 2, 0, 0))
        t = bpy.context.active_object
        t.data.materials.append(WARM)
        return {}
    return run


def onair_box():
    def run():
        box("box", (0.8, 0.14, 0.3), (0, 0, 0), DARK)
        box("face", (0.72, 0.02, 0.22), (0, -0.075, 0.04), gltf_mat("E_onair", "#FF3B30", "prop", emission="#FF3B30", strength=3.0))
        return {}
    return run


def rocket_model():
    def run():
        cyl("plinth", 0.3, 0.3, (0, 0, 0), WHITE, seg=12)
        cyl("body", 0.12, 0.9, (0, 0, 0.3), WHITE, seg=12)
        cyl("nose", 0.12, 0.3, (0, 0, 1.2), BP, seg=12, r2=0.0)
        for a in (0, 120, 240):
            r = math.radians(a)
            box("fin", (0.04, 0.2, 0.26), (0.13 * math.cos(r), 0.13 * math.sin(r), 0.3), BP, rot_z=a + 90)
        cyl("flame", 0.07, 0.12, (0, 0, 0.18), WARM, seg=8, r2=0.1)
        return {}
    return run


def supplement_shelf():
    def run():
        box("back", (1.4, 0.1, 1.7), (0, 0.2, 0), WHITE)
        for k in range(4):
            box("shelf", (1.4, 0.36, 0.04), (0, 0.04, 0.1 + k * 0.42), WHITE)
            for i in range(7):
                m = (BP, GARMENTS[0], BA, SCREEN, BP, GARMENTS[3], BA)[(i + k) % 7]
                cyl("bottle", 0.06, 0.24 + 0.04 * ((i + k) % 3), (-0.6 + i * 0.2, 0.04, 0.14 + k * 0.42), m, seg=8)
        return {}
    return run


def workbench():
    def run():
        box("top", (1.6, 0.7, 0.08), (0, 0, 0.82), WOOD)
        for sx in (-1, 1):
            box("leg", (0.08, 0.6, 0.82), (sx * 0.74, 0, 0), DARK)
        box("shelf", (1.5, 0.6, 0.04), (0, 0, 0.22), DARK)
        box("pegboard", (1.6, 0.05, 0.8), (0, 0.33, 0.9), CORK)
        for i in range(5):
            box("tool", (0.06, 0.03, 0.3), (-0.6 + i * 0.3, 0.3, 1.2), (STEEL, BP, DARK, BA, STEEL)[i])
        for x in (-0.35, 0.35):
            box("monitor", (0.5, 0.04, 0.32), (x, 0.12, 0.92), DARK)
            box("glow", (0.46, 0.01, 0.28), (x, 0.095, 0.94), SCREEN)
        return {}
    return run


def card_board():
    """Canvas board with cards (CoLateral)."""
    def run():
        box("board", (1.4, 0.06, 1.0), (0, 0, 0.6), CORK)
        for sx in (-1, 1):
            box("leg", (0.05, 0.05, 0.6), (sx * 0.6, 0, 0), DARK)
        for r in range(3):
            for c in range(5):
                box("card", (0.2, 0.02, 0.2), (-0.5 + c * 0.25, -0.04, 0.7 + r * 0.28), CARDS[(r + c) % len(CARDS)])
        return {}
    return run


def portfolio_wall():
    def run():
        box("panel", (1.6, 0.06, 1.4), (0, 0, 0.3), WHITE)
        for r in range(2):
            for c in range(3):
                box("frame", (0.42, 0.03, 0.5), (-0.5 + c * 0.5, -0.04, 0.42 + r * 0.62), DARK)
                box("print", (0.36, 0.02, 0.44), (-0.5 + c * 0.5, -0.06, 0.45 + r * 0.62), (BP, BA, PAINT[0], PAINT[1], BP, PAINT[2])[r * 3 + c])
        return {}
    return run


def retro_phone():
    def run():
        box("desk", (0.5, 0.4, 0.04), (0, 0, 0.0), WOOD)
        box("base", (0.28, 0.22, 0.12), (0, 0, 0.04), BP)
        box("handset", (0.32, 0.08, 0.06), (0, -0.02, 0.17), DARK)
        cyl("dial", 0.07, 0.02, (0, -0.1, 0.12), WHITE, seg=10, rot=(90, 0, 0))
        return {}
    return run


def small_stage():
    def run():
        box("deck", (1.8, 1.0, 0.16), (0, 0, 0), DARK)
        box("edge", (1.8, 0.03, 0.04), (0, -0.5, 0.12), LED)
        cyl("mic", 0.015, 0.8, (0.2, -0.2, 0.16), STEEL, seg=6)
        sphere("mic_head", 0.04, (0.2, -0.2, 0.98), DARK, seg=8, rings=5)
        box("speaker_l", (0.3, 0.3, 0.6), (-0.75, 0.2, 0.16), RUBBER)
        box("speaker_r", (0.3, 0.3, 0.6), (0.75, 0.2, 0.16), RUBBER)
        return {}
    return run


def string_lights():
    def run():
        for sx in (-1, 1):
            cyl("pole", 0.02, 1.6, (sx * 0.9, 0, 0), DARK, seg=6)
        for i in range(11):
            x = -0.9 + i * 0.18
            z = 1.55 - 0.18 * math.sin(math.pi * i / 10)
            sphere("bulb", 0.035, (x, 0, z), WARM, seg=6, rings=4)
        return {}
    return run


def community_board():
    def run():
        box("board", (1.2, 0.06, 0.9), (0, 0, 0.7), CORK)
        for sx in (-1, 1):
            box("leg", (0.05, 0.05, 0.7), (sx * 0.55, 0, 0), WOOD)
        for i in range(8):
            box("note", (0.2, 0.02, 0.16), (-0.42 + (i % 4) * 0.28, -0.04, 0.82 + (i // 4) * 0.34), CARDS[i % len(CARDS)])
        return {}
    return run


def landscape_poster():
    """Painted-landscape poster (B2G Pomodoro: scenery)."""
    def run():
        box("frame", (0.9, 0.05, 0.6), (0, 0, 0), WOOD)
        box("sky", (0.82, 0.02, 0.26), (0, -0.03, 0.3), PAINT[2])
        box("hills", (0.82, 0.02, 0.16), (0, -0.035, 0.14), PAINT[3])
        box("sun", (0.14, 0.02, 0.14), (0.2, -0.04, 0.36), PAINT[0])
        box("field", (0.82, 0.02, 0.1), (0, -0.04, 0.04), PAINT[4])
        return {}
    return run


def laptop_desk():
    def run():
        box("top", (1.4, 0.7, 0.05), (0, 0, 0.72), WHITE)
        for sx in (-1, 1):
            box("leg", (0.05, 0.6, 0.72), (sx * 0.64, 0, 0), STEEL)
        for x in (-0.35, 0.35):
            box("base", (0.34, 0.24, 0.02), (x, -0.05, 0.77), STEEL)
            box("lid", (0.34, 0.02, 0.24), (x, 0.08, 0.79), DARK)
            box("screen", (0.3, 0.01, 0.2), (x, 0.065, 0.81), SCREEN)
        chair(-0.35, -0.62, 0)
        chair(0.35, -0.62, 0)
        return {}
    return run


def wireframe_board():
    def run():
        box("board", (1.4, 0.05, 0.9), (0, 0, 0.6), WHITEBOARD)
        for sx in (-1, 1):
            box("leg", (0.04, 0.04, 0.6), (sx * 0.64, 0, 0), STEEL)
        for (x, z, w, h) in ((-0.4, 1.2, 0.4, 0.12), (-0.4, 0.95, 0.4, 0.2), (0.15, 1.2, 0.5, 0.12), (0.15, 0.85, 0.22, 0.28), (0.45, 0.85, 0.22, 0.28)):
            box("wire", (w, 0.02, h), (x, -0.035, z), gltf_mat("M_wire_ink", "#3A4D63", "prop"))
        return {}
    return run


def display_case():
    def run():
        box("base", (1.0, 0.6, 0.8), (0, 0, 0), WOOD)
        box("glass", (0.96, 0.56, 0.5), (0, 0, 0.8), GLASS)
        for i, m in enumerate((BP, STONE, BA)):
            box("artifact", (0.18, 0.18, 0.16 + 0.06 * i), (-0.3 + i * 0.3, 0, 0.8), m)
        box("light", (0.9, 0.5, 0.03), (0, 0, 1.3), WARM)
        return {}
    return run


def pillar():
    def run():
        box("base", (0.6, 0.6, 0.12), (0, 0, 0), STONE)
        cyl("shaft", 0.22, 1.9, (0, 0, 0.12), STONE, seg=12)
        box("capital", (0.6, 0.6, 0.14), (0, 0, 2.02), STONE)
        return {}
    return run


def audio_guide():
    def run():
        box("stand", (0.4, 0.3, 1.0), (0, 0, 0), DARK)
        box("top", (0.44, 0.34, 0.04), (0, 0, 1.0), BP)
        for i in range(4):
            box("handset", (0.06, 0.04, 0.16), (-0.12 + i * 0.08, -0.17, 0.75), (WHITE, BP)[i % 2])
        box("label", (0.3, 0.02, 0.12), (0, -0.16, 0.5), SCREEN)
        return {}
    return run


def track_lights():
    """Empty stores: a ceiling track with spotlights (mounted on the back wall top)."""
    def run():
        box("track", (1.6, 0.06, 0.05), (0, 0, 0), DARK)
        for i in range(5):
            x = -0.64 + i * 0.32
            cyl("spot", 0.06, 0.16, (x, -0.08, -0.16), DARK, seg=8)
            cyl("lens", 0.05, 0.02, (x, -0.08, -0.18), WARM, seg=8)
        return {}
    return run


def main():
    for k, w in WIDTHS.items():
        mk(f"storefront__facade_{k}", facade(w), "storefronts")
        mk(f"storefront__glass_{k}", glazing(w), "storefronts")
        mk(f"storefront__shutter_{k}", shutter(w), "storefronts")
    mk("storefront__blade_sign", blade_sign(), "storefronts")
    mk("storefront__totem_sign", totem_sign(), "storefronts")
    interiors = {
        "interior__clothes_rack": clothes_rack, "interior__display_table": display_table, "interior__wall_shelf": wall_shelf,
        "interior__mannequin": mannequin, "interior__counter": counter, "interior__plant": plant, "interior__poster": poster,
        "interior__cafe_counter": cafe_counter, "interior__cafe_set": cafe_set, "interior__vending": vending,
        "interior__desk_monitors": desk_monitors, "interior__meeting_table": meeting_table, "interior__display_wall": display_wall,
        "interior__server_rack": server_rack, "interior__gaming_chair": gaming_chair, "interior__camera_rig": camera_rig,
        "interior__softbox": softbox, "interior__weight_rack": weight_rack, "interior__treadmill": treadmill,
        "interior__gym_bench": gym_bench, "interior__rower": rower, "interior__bookshelf": bookshelf,
        "interior__reading_table": reading_table, "interior__sofa": sofa, "interior__armchair": armchair,
        "interior__coffee_table": coffee_table, "interior__arcade_cabinet": arcade_cabinet, "interior__prize_machine": prize_machine,
        "interior__clinic_counter": clinic_counter, "interior__waiting_chairs": waiting_chairs, "interior__car_plinth": car_plinth,
        "interior__ring_light": ring_light, "interior__onair_box": onair_box, "interior__rocket_model": rocket_model,
        "interior__supplement_shelf": supplement_shelf, "interior__workbench": workbench, "interior__card_board": card_board,
        "interior__portfolio_wall": portfolio_wall, "interior__retro_phone": retro_phone, "interior__small_stage": small_stage,
        "interior__string_lights": string_lights, "interior__community_board": community_board, "interior__landscape_poster": landscape_poster,
        "interior__laptop_desk": laptop_desk, "interior__wireframe_board": wireframe_board, "interior__display_case": display_case,
        "interior__pillar": pillar, "interior__audio_guide": audio_guide, "interior__track_lights": track_lights,
    }
    for name, fn in interiors.items():
        mk(name, fn(), "interiors")

    # bake ambient occlusion into one shared atlas (TEXCOORD_1 -> material.aoMap), like the city kit
    import bake_ao
    bake_ao.bake(list(K.KIT.objects), size=1024, samples=32)
    report = {}
    for cat in ("storefronts", "interiors"):
        bpy.ops.object.select_all(action="DESELECT")
        for o in K.KIT.objects:
            if CAT.get(o.name) == cat:
                o.select_set(True)
                for m in o.data.materials:
                    if m:
                        m.use_backface_culling = False
        path = os.path.join(ROOT, "public", "city3d", f"library-{cat}.raw.glb")
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                                  export_lights=False, export_cameras=False, export_materials="EXPORT", export_texcoords=True,
                                  export_image_format="WEBP")
        print(f"[shops] exported {cat} -> {path}")
    import numpy as np
    for o in K.KIT.objects:
        if o.name not in CAT:
            continue
        co = np.empty(len(o.data.vertices) * 3, dtype=np.float32)
        o.data.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        lo, hi = co.min(0), co.max(0)
        report[o.name] = {"category": CAT[o.name], "source": "procedural/vibe-tribe", "file": "art/blender/storefronts/storefronts.py",
                          "tris": K.REPORT[o.name]["tris"], "size": [round(float(hi[0] - lo[0]), 4), round(float(hi[2] - lo[2]), 4), round(float(hi[1] - lo[1]), 4)],
                          "origin": "foot", "materials": K.REPORT[o.name]["materials"]}
    json.dump(report, open(os.path.join(HERE, "storefronts-report.json"), "w"), indent=2)
    print(f"[shops] {len(CAT)} assets")


main()
