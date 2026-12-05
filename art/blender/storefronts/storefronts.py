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
Storefront heights follow src/lib/terraces.ts: total 0.68 (glass to 0.52, fascia band 0.16).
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
HT = 0.68 * 4      # facade height
HG = 0.52 * 4      # top of the opening / glass
PIL = 0.28         # pilaster width
DEPTH = 0.30       # facade wall thickness (pilasters + header)
WIDTHS = {"n": 3.0, "m": 4.0, "w": 8.0}   # narrow 0.75, normal 1.0, wide anchor 2.0 cells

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
    }
    for name, fn in interiors.items():
        mk(name, fn(), "interiors")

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
                                  export_lights=False, export_cameras=False, export_materials="EXPORT", export_texcoords=True)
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
