"""Branded pavilion shell shared by every seed room (concepts 16/17: business district).
Neutral architecture, the BRAND is the colour: a brand-colour accent wall, a lightbox
sign (brand name drawn crisply by the SVG overlay), a slim white roof frame, warm
ceiling light strips, a sleek kiosk (the mainframe) and a few small human figures."""
import math
import vt_scene as vt
from vt_scene import box, cyl, plane, toon, emit, sphere, hex_rgb

FRAME = "#F1EEE8"


def lighten(hex_color, k):
    r, g, b = (int(hex_color.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4))
    f = lambda c: max(0, min(255, round(c + (255 - c) * k if k > 0 else c * (1 + k))))
    return "#{:02X}{:02X}{:02X}".format(f(r), f(g), f(b))


def shell(primary, left_wall="#ECE7DE", h=2.35, sign_len=2.6, sign_h=0.5, floor_light=True,
          right_wall=None, frame=FRAME, sign_on="right", posts=True):
    """Build walls, frame, sign and lights. Returns dict of key objects."""
    t = 0.12
    e = 2.0 - t / 2 - 0.02
    wall_r = toon("wall_brand", right_wall or primary, kind="prop")
    wall_l = toon("wall_left", left_wall, kind="prop")
    fm = toon("frame", frame, kind="prop")
    out = {}
    out["left"] = box("wall_left", (t, 3.96, h), (-e, 0.0, 0), wall_l)
    out["right"] = box("wall_right", (3.96 - t, t, h), (0.0 + t / 2, e, 0), wall_r)
    # skirting
    box("skirt_l", (0.03, 3.9, 0.08), (-e + t / 2 + 0.015, 0, 0), toon("skirt", "#D9D3C8"))
    box("skirt_r", (3.84, 0.03, 0.08), (0.06, e - t / 2 - 0.015, 0), toon("skirt", "#D9D3C8"))
    # roof frame: beams along all four top edges + corner posts at the three open corners
    top = h + 0.02
    bw = 0.1
    box("beam_l", (bw, 4.0 - 0.04, bw), (-2.0 + 0.02 + bw / 2, 0, top), fm)
    box("beam_r", (4.0 - 0.04, bw, bw), (0, 2.0 - 0.02 - bw / 2, top), fm)
    if posts:
        for i, (x, y) in enumerate(((-1.93, -1.93), (1.93, 1.93))):
            box(f"post{i}", (0.07, 0.07, top), (x, y, 0), fm)
    # warm light strips under the back beams
    strip = emit("strip", "#FFE3B8", 3.0)
    box("strip_l", (0.03, 3.6, 0.03), (-2.0 + 0.16, 0, top - 0.03), strip)
    box("strip_r", (3.6, 0.03, 0.03), (0, 2.0 - 0.16, top - 0.03), strip)
    # lightbox sign
    if sign_on == "right":
        sx, sy = -0.15, e - t / 2
        box("sign_box", (sign_len, 0.08, sign_h), (sx, sy - 0.04, h - sign_h - 0.18), toon("sign_case", lighten(primary, -0.35)))
        sign = plane("sign_face", sign_len - 0.06, sign_h - 0.06, (sx, sy - 0.081, h - sign_h / 2 - 0.18), emit("sign_face", lighten(primary, -0.1), 1.2), "y")
    else:
        sx, sy = -e + t / 2, 0.15
        box("sign_box", (0.08, sign_len, sign_h), (sx + 0.04, sy, h - sign_h - 0.18), toon("sign_case", lighten(primary, -0.35)))
        sign = plane("sign_face", sign_len - 0.06, sign_h - 0.06, (sx + 0.081, sy, h - sign_h / 2 - 0.18), emit("sign_face", lighten(primary, -0.1), 1.2), "x")
    vt.anchor_quad("sign", sign)
    out["sign"] = sign
    # interior light
    vt.point_light("int_a", (-0.6, 0.6, h - 0.25), "#FFD9A8", energy=120, radius=0.8)
    vt.point_light("int_b", (0.9, -0.6, h - 0.1), "#FFE7C8", energy=70, radius=0.8)
    vt.point_light("brand_wash", (0.0, 1.3, 0.6), primary, energy=30, radius=0.8)
    return out


def kiosk(loc, facing="x", accent="#F2C06B", name="kiosk", h=1.3):
    """Sleek white kiosk with a portrait screen: the room's mainframe."""
    x, y = loc
    white = toon("kiosk_white", "#F4F2EE", kind="prop")
    dark = toon("kiosk_dark", "#1A1F28", kind="prop")
    box(f"{name}_foot", (0.42, 0.42, 0.04), (x, y, 0), white)
    if facing == "x":
        body = box(f"{name}_body", (0.16, 0.44, h), (x, y, 0.04), white)
        bezel = box(f"{name}_bezel", (0.03, 0.4, 0.72), (x + 0.085, y, h - 0.72 - 0.04), dark)
        scr = plane(f"{name}_screen", 0.34, 0.64, (x + 0.102, y, h - 0.36 - 0.04), emit(f"{name}_scr", "#CFE7F5", 1.0), "x")
        lip = box(f"{name}_lip", (0.03, 0.44, 0.03), (x + 0.085, y, 0.3), toon("kiosk_accent", accent))
    else:
        body = box(f"{name}_body", (0.44, 0.16, h), (x, y, 0.04), white)
        bezel = box(f"{name}_bezel", (0.4, 0.03, 0.72), (x, y - 0.085, h - 0.72 - 0.04), dark)
        scr = plane(f"{name}_screen", 0.34, 0.64, (x, y - 0.102, h - 0.36 - 0.04), emit(f"{name}_scr", "#CFE7F5", 1.0), "y")
        lip = box(f"{name}_lip", (0.44, 0.03, 0.03), (x, y - 0.085, 0.3), toon("kiosk_accent", accent))
    vt.anchor_quad("kiosk", scr)
    vt.mainframe(body, bezel, scr)
    return body, scr


def person(name, loc, rot=0.0, color="#4A5466", h=1.4, pose="stand"):
    """Small elegant human figure (architectural-model style)."""
    x, y = loc
    m = toon(f"person_{color}", color, kind="prop")
    skin = toon("person_head", "#D9CFC2", kind="prop")
    s = h / 1.55
    if pose == "sit":
        cyl(f"{name}_legs", 0.1 * s, 0.42 * s, (x, y, 0), m, seg=10)
        torso_z = 0.45 * s
    else:
        for side in (-1, 1):
            a = math.radians(rot + 90)
            cyl(f"{name}_leg{side}", 0.045 * s, 0.75 * s, (x + math.cos(a) * 0.06 * side * s, y + math.sin(a) * 0.06 * side * s, 0), m, seg=8)
        torso_z = 0.75 * s
    cyl(f"{name}_torso", 0.11 * s, 0.52 * s, (x, y, torso_z), m, seg=12, r2=0.13 * s)
    sphere(f"{name}_sh", 0.13 * s, (x, y, torso_z + 0.5 * s), m, seg=12, rings=6, scale=(1, 0.8, 0.45))
    sphere(f"{name}_head", 0.1 * s, (x, y, torso_z + 0.7 * s), skin, seg=12, rings=8, scale=(1, 1, 1.15))


def planter(name, loc, s=1.0, leaf="#5E9A4E"):
    x, y = loc
    box(f"{name}_pot", (0.42 * s, 0.42 * s, 0.42 * s), (x, y, 0), toon("planter", "#E9E5DD"))
    lm = toon(f"leaf_{leaf}", leaf, kind="foliage")
    lm2 = toon("leaf_dark", "#467A3F", kind="foliage")
    cyl(f"{name}_trunk", 0.03 * s, 0.5 * s, (x, y, 0.42 * s), toon("trunk", "#6E4A33"), seg=6)
    sphere(f"{name}_c1", 0.3 * s, (x, y, 1.05 * s), lm, seg=10, rings=7)
    sphere(f"{name}_c2", 0.22 * s, (x + 0.15 * s, y - 0.1 * s, 0.9 * s), lm2, seg=9, rings=6)
    sphere(f"{name}_c3", 0.2 * s, (x - 0.12 * s, y + 0.12 * s, 1.3 * s), lm, seg=9, rings=6)


def wall_screen(name, side, along, z0, w, h, color="#1E2230", frame="#15181E", anchor=None):
    """Flat screen / board mounted on a back wall. side 'right' (y=+2 wall, faces -Y)
    or 'left' (x=-2 wall, faces +X). along = position along the wall. Returns the face."""
    fm = toon(f"{name}_frame", frame)
    if side == "right":
        box(f"{name}_frame", (w + 0.08, 0.05, h + 0.08), (along, 1.835, z0 - 0.04), fm)
        face = plane(name, w, h, (along, 1.807, z0 + h / 2), emit(f"{name}_m", color, 1.0), "y")
    else:
        box(f"{name}_frame", (0.05, w + 0.08, h + 0.08), (-1.835, along, z0 - 0.04), fm)
        face = plane(name, w, h, (-1.807, along, z0 + h / 2), emit(f"{name}_m", color, 1.0), "x")
    vt.anchor_quad(anchor or name, face)
    return face


def glass_box(name, size, loc):
    """Clear glass vitrine (Cycles transmission); hidden in the overlay mask pass."""
    import bpy
    m = bpy.data.materials.new(f"{name}_glass")
    m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Transmission Weight"].default_value = 1.0
    p.inputs["Roughness"].default_value = 0.02
    p.inputs["IOR"].default_value = 1.2
    p.inputs["Base Color"].default_value = (0.95, 0.97, 1.0, 1)
    return box(name, size, loc, m)


def frame_art(name, side, along, z, w, h, colors, frame="#2A2E36"):
    """A framed abstract print on a back wall (colour blocks, no invented logos)."""
    fm = toon(f"{name}_fr", frame)
    if side == "left":
        box(f"{name}_frame", (0.04, w, h), (-1.84, along, z), fm)
        for i, c in enumerate(colors):
            box(f"{name}_b{i}", (0.01, w * 0.8 / len(colors), h * (0.5 + 0.35 * ((i * 7) % 3) / 2)),
                (-1.815, along - w * 0.4 + (i + 0.5) * w * 0.8 / len(colors), z + 0.06), toon(f"{name}_c{c}", c))
    else:
        box(f"{name}_frame", (w, 0.04, h), (along, 1.84, z), fm)
        for i, c in enumerate(colors):
            box(f"{name}_b{i}", (w * 0.8 / len(colors), 0.01, h * (0.5 + 0.35 * ((i * 7) % 3) / 2)),
                (along - w * 0.4 + (i + 0.5) * w * 0.8 / len(colors), 1.815, z + 0.06), toon(f"{name}_c{c}", c))


def wall_clock(name, side, along, z, r=0.2):
    if side == "left":
        cyl(f"{name}_rim", r, 0.04, (-1.86, along, z), toon("clock_rim", "#2A2E36"), seg=28, rot=(0, 90, 0))
        cyl(f"{name}_face", r * 0.88, 0.01, (-1.82, along, z), toon("clock_face", "#FBF8F1"), seg=28, rot=(0, 90, 0))
    else:
        cyl(f"{name}_rim", r, 0.04, (along, 1.86, z), toon("clock_rim", "#2A2E36"), seg=28, rot=(90, 0, 0))
        cyl(f"{name}_face", r * 0.88, 0.01, (along, 1.82, z), toon("clock_face", "#FBF8F1"), seg=28, rot=(90, 0, 0))
