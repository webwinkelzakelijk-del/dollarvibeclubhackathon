"""City-mode modular building kit (Lane E -> Lane K).

Every PART (ground floor, stackable floor, roof) is modelled with its base at z = 0,
centred on the cell, and rendered on the ROOM canvas (512 x 512, cell diamond top
vertex at (256, 256) at the part's base elevation). Lane K stacks parts by shifting
each one up by its base elevation (ground 0, floor k: 56 + 44*(k-1), roof: top).

Block = the cell diamond inset to 76 % (centred): 3.04 x 3.04 units of a 4-unit cell.
Ground floor 56 px tall, each floor 44 px (canvas px at 512 scale).
Only the two visible faces (-Y = front-left, +X = front-right) carry facade detail.

Objects are tagged for the extra passes:
  o["vt_mask"]  = True  -> white in <part>-mask.webp (CSS brand tint, multiply)
  o["vt_light"] = True  -> warm in <part>-lights.webp (night windows), 1 in ~3 stays dark
"""
import math
import random
import bpy
import vt_scene as vt
from vt_scene import box, cyl, plane, sphere, toon, emit, hex_rgb

PX = 0.866025 * vt.CANVAS / (vt.TILE * vt.SQRT2)   # canvas px per world unit of height (78.38)
HG = 56 / PX                                        # ground floor height
HF = 44 / PX                                        # one floor
B = vt.TILE * 0.76                                  # block side
H = B / 2                                           # half block
OVER = 2.2 / PX                                     # floors/roofs reach 2 px below their base (no seams)
E = 0.004                                           # offset of facade planes from the wall


# ---------------------------------------------------------------- materials ---
def mat_glass():
    key = ("city", "glass")
    if key in vt.STATE["mats"]:
        return vt.STATE["mats"][key]
    m = bpy.data.materials.new("city_glass")
    m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*hex_rgb("#7FA3C4"), 1)
    p.inputs["Metallic"].default_value = 0.25
    p.inputs["Roughness"].default_value = 0.08
    p.inputs["Emission Color"].default_value = (*hex_rgb("#5E7FA0"), 1)
    p.inputs["Emission Strength"].default_value = 0.12
    p.inputs["Coat Weight"].default_value = 1.0
    p.inputs["Coat Roughness"].default_value = 0.03
    vt.STATE["mats"][key] = m
    return m


def mat_interior():
    """Lobby / shop interior hint: warm, slightly emissive."""
    return emit("city_interior", "#F2D9B0", 0.9)


def neutral(name, color, kind="prop"):
    return toon(f"city_{name}", color, kind=kind)


def tag(o, mask=False, light=False):
    if mask:
        o["vt_mask"] = True
    if light:
        o["vt_light"] = True
    return o


# ------------------------------------------------------------- face helpers ---
def face_box(face, along, z, w, h, depth, mat, out=0.0):
    """A box sitting on a visible face. face 'L' = -Y face (front-left on screen),
    'R' = +X face (front-right). `along` = centre position along the face measured
    from the face's left end (as seen on screen), z = bottom."""
    if face == "L":   # runs along +X, at y = -H; screen-left end is x = -H
        x = -H + along
        return box(f"fb", (w, depth, h), (x, -H - depth / 2 + out, z), mat)
    else:             # runs along +Y, at x = +H; screen-left end is y = -H
        y = -H + along
        return box(f"fb", (depth, w, h), (H + depth / 2 - out, y, z), mat)


def face_plane(face, along, zc, w, h, mat, off=E):
    """A plane on a visible face (vertex order bl, br, tr, tl as seen on screen)."""
    if face == "L":
        return plane("fp", w, h, (-H + along, -H - off, zc), mat, "y")
    return plane("fp", w, h, (H + off, -H + along, zc), mat, "x")


def window(face, along, z, w, h, frame_mat, frame=0.035, mask_frame=True, light=True, glass=None, mullions=0):
    """Glass pane + frame (+ optional vertical mullions). Returns the glass plane."""
    g = face_plane(face, along, z + h / 2, w, h, glass or mat_glass(), off=E)
    tag(g, light=light)
    for (dw, dh, da, dz) in ((w + 2 * frame, frame, 0, -frame), (w + 2 * frame, frame, 0, h),
                             (frame, h, -(w + frame) / 2, 0), (frame, h, (w + frame) / 2, 0)):
        tag(face_box(face, along + da, z + dz, dw, dh, 0.035, frame_mat), mask=mask_frame)
    for k in range(mullions):
        a = along - w / 2 + w * (k + 1) / (mullions + 1)
        tag(face_box(face, a, z, frame * 0.6, h, 0.025, frame_mat), mask=mask_frame)
    return g


def core(h, mat, z0=0.0):
    return box("core", (B, B, h - z0), (0, 0, z0), mat)


def slab_band(z, mat, t=0.06, out=0.03, mask=True):
    o = box("band", (B + 2 * out, B + 2 * out, t), (0, 0, z), mat)
    return tag(o, mask=mask)


def sign_band(face, along, z, w, h, mat):
    """Flat empty sign band; returns the front plane (anchor)."""
    tag(face_box(face, along, z, w, h, 0.06, mat), mask=True)
    p = face_plane(face, along, z + h / 2, w - 0.02, h - 0.02, mat, off=0.061)
    tag(p, mask=True)
    return p


def entrance(face, along, w=0.62, h=0.5, frame_mat=None, canopy_mat=None):
    """Glass entrance with a warm lit interior hint and a canopy."""
    fm = frame_mat or neutral("steel", "#8E97A3", "metal")
    tag(face_plane(face, along, h / 2, w, h, mat_interior(), off=E), light=True)
    tag(face_box(face, along, 0, 0.03, h, 0.03, fm))  # door split
    for (dw, dh, da, dz) in ((w + 0.08, 0.04, 0, h), (0.04, h, -(w + 0.04) / 2, 0), (0.04, h, (w + 0.04) / 2, 0)):
        face_box(face, along + da, dz, dw, dh, 0.04, fm)
    if canopy_mat is not None:
        tag(face_box(face, along, h + 0.04, w + 0.2, 0.04, 0.28, canopy_mat), mask=True)


# -------------------------------------------------------------------- styles --
# Near-future material language: white composite, light reflective glass, brushed
# steel, rounded footprints; the BRAND lives in the masked parts (LED lines, accent
# panels, holo signs) which the renderer tints (multiply by day, screen-glow at night).
# Each style: ground() / floor() -> dict(sign=<plane or None>, logo=<hidden plane>).

def rounded_pts(half, r, seg=6):
    pts = []
    for cx, cy, a0 in ((half - r, -half + r, -90), (half - r, half - r, 0), (-half + r, half - r, 90), (-half + r, -half + r, 180)):
        for k in range(seg + 1):
            a = math.radians(a0 + 90 * k / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def rprism(name, half, r, z0, z1, mat):
    return vt.poly_prism(name, rounded_pts(half, r), z1 - z0, (0, 0, z0), mat, axis="z")


def led_ring(z, r, half=None, t=0.028, out=0.022, name="led"):
    """A brand LED line wrapping the building at height z (masked + lit at night)."""
    o = rprism(name, (half or H) + out, r + out, z, z + t, emit("city_led", "#F4F6F8", 0.9))
    return tag(o, mask=True)


def corner_led(r, z0, z1, name="cled"):
    """Vertical LED edge on the visible front corner (x=+H, y=-H)."""
    cx, cy = H - r + r * math.cos(math.radians(-45)) + 0.012, -H + r + r * math.sin(math.radians(-45)) - 0.012
    return tag(cyl(name, 0.018, z1 - z0, (cx, cy, z0), emit("city_led", "#F4F6F8", 0.9), seg=8), mask=True)


def white():
    return neutral("composite", "#F1F2F4")


def steel():
    return neutral("steel", "#B4BCC6", "metal")


def _logo_plane(h_top, size=0.5, r=0.0):
    p = face_plane("R", B * 0.5, h_top - size / 2 - 0.06, size, size, None, off=0.07)
    p.hide_render = True
    return p


def holo_sign(face, along, z, w, h):
    """Holo sign band: a thin steel frame + a translucent light panel (masked)."""
    tag(face_box(face, along, z - 0.02, w + 0.04, 0.02, 0.07, steel()), mask=False)
    p = face_plane(face, along, z + h / 2, w, h, emit("holo", "#EAF2FA", 1.1), off=0.07)
    return tag(p, mask=True)


# glass-tower: rounded glass volume, white slab bands, LED edge lines
R_GT = 0.42


def glass_ground():
    rprism("core", H - 0.06, R_GT - 0.06, 0, HG, mat_interior())
    rprism("glass", H - 0.02, R_GT - 0.02, 0.02, HG - 0.1, mat_glass())
    tag(rprism("canopy", H + 0.12, R_GT + 0.12, HG - 0.1, HG - 0.04, white()), mask=False)
    led_ring(HG - 0.12, R_GT + 0.12, half=H + 0.1, name="led_canopy")
    for face in ("L", "R"):
        for i in range(1, 6):
            face_box(face, B * i / 6, 0.02, 0.022, HG - 0.12, 0.03, steel())
    tag(face_plane("L", B * 0.42, (HG - 0.14) / 2, 0.5, HG - 0.18, mat_interior(), off=0.03), light=True)
    sign = holo_sign("L", B * 0.5, HG - 0.04 - 0.0, B * 0.6, 0.11)
    corner_led(R_GT, 0.02, HG - 0.1)
    return dict(sign=sign, logo=_logo_plane(HG, 0.36))


def glass_floor():
    rprism("glass", H, R_GT, -OVER, HF, mat_glass())
    rprism("slab", H + 0.03, R_GT + 0.03, 0, 0.07, white())
    led_ring(0.07, R_GT + 0.03, half=H + 0.01, t=0.02, name="led_slab")
    corner_led(R_GT, 0.07, HF)
    for face in ("L", "R"):
        for i in range(1, 5):
            face_box(face, R_GT + (B - 2 * R_GT) * i / 5, 0.07, 0.02, HF - 0.07, 0.025, steel())
        for i in range(4):
            a = R_GT + (B - 2 * R_GT) * (i + 0.5) / 4
            tag(face_plane(face, a, 0.07 + (HF - 0.07) / 2, (B - 2 * R_GT) / 4 - 0.04, HF - 0.11, mat_glass(), off=0.002), light=True)
    return dict(sign=None, logo=_logo_plane(HF + 0.1, 0.36))


# office: white composite with ribbon glazing and horizontal light bands
R_OF = 0.22


def office_ground():
    rprism("core", H, R_OF, 0, HG, white())
    for face in ("L", "R"):
        g = face_plane(face, B * 0.5, 0.04 + (HG - 0.24) / 2, B - 2 * R_OF - 0.1, HG - 0.24, mat_interior())
        tag(g, light=True)
        for i in range(1, 5):
            face_box(face, R_OF + 0.05 + (B - 2 * R_OF - 0.1) * i / 5, 0.04, 0.02, HG - 0.24, 0.02, steel())
    led_ring(HG - 0.16, R_OF, name="led_band")
    sign = holo_sign("L", B * 0.5, HG - 0.12, B * 0.58, 0.09)
    return dict(sign=sign, logo=_logo_plane(HG, 0.32))


def office_floor():
    rprism("core", H, R_OF, -OVER, HF, white())
    for face in ("L", "R"):
        g = face_plane(face, B * 0.5, 0.12 + (HF - 0.2) / 2, B - 2 * R_OF - 0.06, HF - 0.2, mat_glass())
        tag(g, light=True)
        for i in range(1, 6):
            face_box(face, R_OF + 0.03 + (B - 2 * R_OF - 0.06) * i / 6, 0.12, 0.018, HF - 0.2, 0.015, steel())
    led_ring(0.06, R_OF, t=0.022, name="led_band")
    return dict(sign=None, logo=_logo_plane(HF + 0.1, 0.32))


# brick-loft -> warm terracotta panel loft with green terraces
def _terra():
    return vt.tex_mat("city_terra", "#C98A6A", "#BF7F60", "#E8DCCF", 0.5, HF / 2, 0.008, vertical=True, kind="stone")


def _planter_row(face, z, w):
    tag(face_box(face, B * 0.5, z, w, 0.1, 0.14, neutral("planter_box", "#F1F2F4")), mask=True)
    lm = toon("loft_leaf", "#6FA35A", kind="foliage")
    n = 7
    for i in range(n):
        a = B * 0.5 - w / 2 + w * (i + 0.5) / n
        if face == "L":
            sphere("leaf", 0.07, (-H + a, -H - 0.08, z + 0.13), lm, seg=7, rings=5)
        else:
            sphere("leaf", 0.07, (H + 0.08, -H + a, z + 0.13), lm, seg=7, rings=5)


def loft_ground():
    rprism("core", H, 0.06, 0, HG, _terra())
    for face in ("L", "R"):
        for i in range(3):
            if face == "L" and i == 0:
                continue
            window(face, B * (i + 0.5) / 3, 0.05, B / 3 - 0.16, HG - 0.22, steel(), frame=0.03, mullions=1)
    entrance("L", B * 0.5 / 3, w=B / 3 - 0.18, h=HG - 0.2, frame_mat=steel(), canopy_mat=white())
    sign = holo_sign("L", B * 0.62, HG - 0.13, B * 0.56, 0.09)
    return dict(sign=sign, logo=_logo_plane(HG, 0.32))


def loft_floor():
    rprism("core", H, 0.06, -OVER, HF, _terra())
    for face in ("L", "R"):
        for i in range(3):
            window(face, B * (i + 0.5) / 3, 0.12, B / 3 - 0.18, HF - 0.18, steel(), frame=0.03, mask_frame=False, mullions=1)
        _planter_row(face, 0.0, B - 0.2)
    return dict(sign=None, logo=_logo_plane(HF + 0.1, 0.32))


# storefront -> curved glass retail podium with a holo sign
R_ST = 0.75


def store_ground():
    rprism("core", H - 0.05, R_ST - 0.05, 0, HG, mat_interior())
    g = rprism("glass", H - 0.01, R_ST - 0.01, 0.03, HG - 0.12, mat_glass())
    tag(g, light=True)
    g["vt_light_big"] = True
    tag(rprism("canopy", H + 0.14, R_ST + 0.14, HG - 0.12, HG - 0.05, white()), mask=False)
    led_ring(HG - 0.13, R_ST + 0.14, half=H + 0.12, name="led_canopy")
    for face in ("L", "R"):
        for i in range(1, 4):
            face_box(face, R_ST + (B - 2 * R_ST) * i / 4, 0.03, 0.02, HG - 0.15, 0.03, steel())
    sign = holo_sign("L", B * 0.45, HG - 0.05, B * 0.62, 0.12)
    return dict(sign=sign, logo=_logo_plane(HG, 0.3))


def store_floor():
    rprism("core", H, R_ST, -OVER, HF, white())
    for face in ("L", "R"):
        g = face_plane(face, B * 0.5, 0.1 + (HF - 0.2) / 2, B - 2 * R_ST - 0.04, HF - 0.2, mat_glass())
        tag(g, light=True)
    # curved glazing wrapping the front corner
    cg = rprism("corner_glass", H + 0.005, R_ST + 0.005, 0.1, HF - 0.1, mat_glass())
    tag(cg, light=True)
    rprism("core_in", H + 0.012, R_ST + 0.012, 0.0, 0.1, white())
    led_ring(HF - 0.1, R_ST, half=H + 0.012, t=0.02, name="led_top")
    return dict(sign=None, logo=_logo_plane(HF + 0.1, 0.3))


# studio -> media cube with LED screen facade
def studio_ground():
    rprism("core", H, 0.05, 0, HG, neutral("graphite", "#2C3038"))
    for face in ("L", "R"):
        g = face_plane(face, B * 0.58 if face == "L" else B * 0.5, 0.04 + (HG - 0.26) / 2, B * 0.62 if face == "L" else B * 0.84, HG - 0.26, mat_interior())
        tag(g, light=True)
    entrance("L", B * 0.13, w=0.3, h=HG - 0.24, frame_mat=steel())
    led_ring(HG - 0.18, 0.05, name="led_band")
    sign = holo_sign("L", B * 0.58, HG - 0.14, B * 0.62, 0.1)
    return dict(sign=sign, logo=_logo_plane(HG, 0.32))


def studio_floor():
    rprism("core", H, 0.05, -OVER, HF, neutral("graphite", "#2C3038"))
    for face in ("L", "R"):
        # LED screen panels (brand colour by mask; they glow at night)
        scr = face_plane(face, B * 0.5, 0.06 + (HF - 0.12) / 2, B - 0.16, HF - 0.12, emit("screen_panel", "#DDE3EA", 0.9))
        tag(scr, mask=True)
        for k in range(1, 6):
            face_box(face, 0.08 + (B - 0.16) * k / 6, 0.06, 0.012, HF - 0.12, 0.012, neutral("graphite", "#2C3038"))
    return dict(sign=None, logo=_logo_plane(HF + 0.1, 0.34))


# landmark -> sculptural white building with arched openings
def _arch_window(face, along, z, w, h, mat, ring=True):
    pts = vt.arch_pts(w, h, 0.03 if ring else w / 2 - 0.001, 12)
    o = vt.poly_prism("arch", pts, 0.02, (0, 0, 0), mat, axis="y" if face == "L" else "x")
    if face == "L":
        o.location = (-H + along, -H - 0.012, z)
    else:
        o.location = (H + 0.012, -H + along, z)
    return o


def landmark_ground():
    w_ = neutral("lm_white", "#F5F3EE")
    rprism("core", H, 0.12, 0, HG, w_)
    for face in ("L", "R"):
        for i in range(3):
            a = B * (i + 0.5) / 3
            ww, hh = (0.6, HG - 0.12) if (face == "L" and i == 1) else (0.42, HG - 0.2)
            g = face_plane(face, a, 0.02 + (hh - ww / 2) / 2, ww - 0.02, hh - ww / 2, mat_interior(), off=0.006)
            tag(g, light=True)
            tag(_arch_window(face, a, 0.02, ww, hh, emit("city_led", "#F4F6F8", 0.9)), mask=True)
    sign = holo_sign("L", B * 0.5, HG - 0.02, B * 0.44, 0.08)
    return dict(sign=sign, logo=_logo_plane(HG, 0.3))


def landmark_floor():
    w_ = neutral("lm_white", "#F5F3EE")
    rprism("core", H, 0.12, -OVER, HF, w_)
    for face in ("L", "R"):
        for i in range(4):
            a = B * (i + 0.5) / 4
            ww, hh = 0.32, HF - 0.12
            g = face_plane(face, a, 0.06 + (hh - ww / 2) / 2, ww - 0.02, hh - ww / 2, mat_glass(), off=0.006)
            tag(g, light=True)
            tag(_arch_window(face, a, 0.06, ww, hh, emit("city_led", "#F4F6F8", 0.9)), mask=True)
    return dict(sign=None, logo=_logo_plane(HF + 0.1, 0.3))


STYLES = {
    "glass-tower": (glass_ground, glass_floor),
    "office": (office_ground, office_floor),
    "brick-loft": (loft_ground, loft_floor),
    "storefront": (store_ground, store_floor),
    "studio": (studio_ground, studio_floor),
    "landmark": (landmark_ground, landmark_floor),
}


# --------------------------------------------------------------------- roofs --
def _roof_base(rim=True):
    rprism("roof_slab", H, 0.2, -OVER, 0.05, neutral("roof", "#D9DDE2", "stone"))
    if rim:  # thin LED rim just under the roof edge (only its outer edge shows)
        led_ring(0.0, 0.2, t=0.025, out=0.014, name="led_roof")


def roof_flat():
    """Landing pad: circular pad, light ring, H marker."""
    _roof_base()
    cyl("pad", 1.05, 0.06, (0, 0, 0.04), neutral("pad", "#3A3F48"), seg=48)
    tag(cyl("pad_ring", 1.0, 0.012, (0, 0, 0.1), emit("pad_ring", "#F4F6F8", 1.2), seg=48), mask=True, light=True)
    cyl("pad_in", 0.94, 0.014, (0, 0, 0.1), neutral("pad", "#3A3F48"), seg=48)
    mk = neutral("pad_mark", "#F1F2F4")
    for x in (-0.22, 0.22):
        box("h_leg", (0.08, 0.5, 0.005), (x, 0, 0.114), mk)
    box("h_bar", (0.44, 0.08, 0.005), (0, 0, 0.114), mk)
    for i in range(8):
        a = 2 * math.pi * i / 8
        tag(cyl(f"pad_lamp{i}", 0.03, 0.03, (math.cos(a) * 1.12, math.sin(a) * 1.12, 0.04), emit("pad_lamp", "#BFE9FF", 2.0), seg=8), light=True)
    return {}


def roof_garden():
    _roof_base()
    box("lawn", (B - 0.1, B - 0.1, 0.05), (0, 0, 0.04), toon("roof_lawn", "#7FAE5E", kind="foliage"))
    for i, (x, y, s) in enumerate(((-0.8, 0.8, 1.0), (0.75, 0.75, 0.8), (-0.7, -0.65, 0.75), (0.85, -0.7, 0.9))):
        cyl(f"pl{i}", 0.17, 0.18, (x, y, 0.07), neutral("planter", "#F1F2F4"), seg=14)
        sphere(f"tr{i}", 0.27 * s, (x, y, 0.45 * s + 0.2), toon("roof_leaf", "#5E9A4E", kind="foliage"), seg=12, rings=8)
    box("path", (0.36, B - 0.3, 0.012), (0, 0, 0.09), neutral("deck", "#E3DCCF"))
    glass = bpy.data.materials.new("rail_glass")
    glass.use_nodes = True
    p = glass.node_tree.nodes.get("Principled BSDF")
    p.inputs["Transmission Weight"].default_value = 1.0
    p.inputs["Roughness"].default_value = 0.05
    for (sx, sy, lx, ly) in ((B - 0.04, 0.02, 0, -H + 0.02), (0.02, B - 0.04, H - 0.02, 0)):
        box("rail", (sx, sy, 0.18), (lx, ly, 0.04), glass)
    return {}


def roof_terrace():
    _roof_base()
    box("deck", (B - 0.1, B - 0.1, 0.04), (0, 0, 0.04), vt.tex_mat("city_deck", "#D3B48F", "#C9A882", "#A68562", 1.2, 0.12, 0.006, kind="prop"))
    for i, (x, y) in enumerate(((-0.6, 0.45), (0.55, -0.35))):
        cyl(f"tbl{i}", 0.15, 0.28, (x, y, 0.08), neutral("table", "#F1F2F4"), seg=14)
        cyl(f"pole{i}", 0.014, 0.6, (x, y, 0.08), steel(), seg=6)
        tag(cyl(f"umb{i}", 0.42, 0.1, (x, y, 0.64), neutral("umbrella", "#FFFFFF", "soft"), seg=16, r2=0.02), mask=True)
    box("lounge", (0.9, 0.34, 0.18), (0.1, 0.95, 0.08), neutral("lounge", "#F1F2F4", "soft"))
    for k in range(11):
        t = k / 10
        tag(sphere(f"bulb{k}", 0.024, (-H + 0.12 + t * (B - 0.24), H - 0.12, 0.62 - math.sin(t * math.pi) * 0.12), emit("bulb", "#FFE7B8", 1.4), seg=6, rings=4), light=True)
    return {}


def roof_antenna():
    """Slim spire with a beacon + a comms dish."""
    _roof_base()
    s = steel()
    cyl("spire_base", 0.24, 0.16, (0.25, 0.35, 0.04), white(), seg=20, r2=0.16)
    cyl("spire", 0.07, 1.7, (0.25, 0.35, 0.2), white(), seg=16, r2=0.012)
    for z in (0.5, 0.9, 1.25):
        tag(cyl(f"spire_led{z}", 0.07 * (1 - z / 1.75) + 0.012, 0.02, (0.25, 0.35, 0.2 + z), emit("city_led", "#F4F6F8", 0.9), seg=16), mask=True)
    tag(sphere("beacon", 0.045, (0.25, 0.35, 1.93), emit("beacon", "#FF5A4A", 2.2), seg=8, rings=5), light=True)
    dish = cyl("dish", 0.24, 0.06, (-0.65, -0.35, 0.34), white(), seg=20, r2=0.05)
    dish.rotation_euler = (math.radians(-40), 0, math.radians(30))
    cyl("dish_post", 0.03, 0.3, (-0.65, -0.35, 0.04), s, seg=6)
    return {}


def roof_billboard():
    """Holo billboard: slim frame, light panel (anchor quad 'billboard')."""
    _roof_base()
    w, h, z0 = B * 0.84, 0.8, 0.42
    for x in (-w / 2 + 0.2, w / 2 - 0.2):
        cyl("leg", 0.03, z0, (x, 0.35, 0.04), steel(), seg=8)
    tag(box("bb_frame", (w + 0.06, 0.05, h + 0.06), (0, 0.35, z0), white()), mask=True)
    face = plane("bb_face", w, h, (0, 0.35 - 0.026, z0 + 0.03 + h / 2), emit("bb_face", "#EEF3F8", 0.8), "y")
    tag(face, light=True)
    return {"billboard": face}


def roof_dome():
    """Geodesic glass dome on a white drum."""
    _roof_base()
    cyl("drum", 0.9, 0.18, (0, 0, 0.04), white(), seg=48)
    led_ring(0.2, 0.9, half=0.9, t=0.02, out=0.01, name="led_drum")
    g = bpy.data.materials.new("dome_glass")
    g.use_nodes = True
    p = g.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*hex_rgb("#BFD6EA"), 1)
    p.inputs["Metallic"].default_value = 0.3
    p.inputs["Roughness"].default_value = 0.06
    p.inputs["Emission Color"].default_value = (*hex_rgb("#F2D9B0"), 1)
    p.inputs["Emission Strength"].default_value = 0.15
    d = vt.sphere("dome", 0.86, (0, 0, 0.22), g, seg=18, rings=9, scale=(1, 1, 0.82))
    for poly in d.data.polygons:
        poly.use_smooth = False
    tag(d, light=True)
    d["vt_light_big"] = True
    tag(cyl("finial", 0.04, 0.2, (0, 0, 0.92), white(), seg=10), mask=True)
    return {}


ROOFS = {"flat": roof_flat, "garden": roof_garden, "terrace": roof_terrace,
         "antenna": roof_antenna, "billboard": roof_billboard, "dome": roof_dome}


# -------------------------------------------------------------------- passes --
def _holdout():
    m = bpy.data.materials.new("pass_holdout")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    o = nt.nodes.new("ShaderNodeOutputMaterial")
    h = nt.nodes.new("ShaderNodeHoldout")
    nt.links.new(h.outputs[0], o.inputs["Surface"])
    return m


def _pass(path, pick, seed=1):
    """Render a flat pass: pick(obj) -> hex colour or None (holdout)."""
    sc = bpy.context.scene
    hold = _holdout()
    rnd = random.Random(seed)
    for ob in sc.objects:
        if ob.type != "MESH" or ob.hide_render:
            continue
        c = pick(ob, rnd)
        mats = ob.data.materials
        mats.clear()
        mats.append(emit(f"pass_{c}", c, 1.0) if c else hold)
        for m in ob.modifiers:
            m.show_render = m.type != "BEVEL" or True
    sc.render.engine = "BLENDER_EEVEE"
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0.0
    sc.compositing_node_group = None
    sc.render.use_freestyle = False
    sc.eevee.taa_render_samples = 16
    sc.render.film_transparent = True
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def render_part(name, out_dir, anchors=None, lights=True, masks=True):
    """Main (octane) render + mask + lights passes for the current scene."""
    import os
    os.makedirs(out_dir, exist_ok=True)
    for k, obj in (anchors or {}).items():
        if obj is not None:
            vt.anchor_quad(k, obj)
    vt.STATE["mask"] = []  # no overlay mask pass for kit parts
    vt.finish(name, out_dir)
    if masks:
        _pass(os.path.join(out_dir, f"{name}-mask.png"), lambda o, r: "#FFFFFF" if o.get("vt_mask") else None)
    if lights:
        def lit(o, r):
            if not o.get("vt_light"):
                return None
            if o.get("vt_light_big"):
                return "#7A5C38"
            return ("#B08048", "#C39558", "#9C7442")[r.randrange(3)] if r.random() < 0.7 else None
        import zlib
        _pass(os.path.join(out_dir, f"{name}-lights.png"), lit, seed=zlib.crc32(name.encode()))
