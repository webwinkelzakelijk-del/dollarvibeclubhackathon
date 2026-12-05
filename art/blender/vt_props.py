"""Reusable low-poly props for Vibe Tribe rooms (all built on vt_scene helpers).
Conventions: loc = floor position (x, y) of the prop's centre; facing 'x' means the
prop's front looks at +X (screen lower-left side), 'y' means it looks at -Y
(screen lower-right side). Both are visible from the camera."""
import math
from mathutils import Vector
import vt_scene as vt
from vt_scene import box, cyl, sphere, plane, toon, emit, PAL, poly_prism


def _rot(facing):
    return 0.0 if facing == "x" else -90.0


def _xy(loc, dx, dy, facing):
    """Offset (dx forward, dy sideways-right) relative to the facing direction."""
    x, y = loc
    if facing == "x":
        return (x + dx, y + dy)
    return (x + dy, y - dx)


def desk(name, loc, w=1.2, d=0.6, h=0.72, facing="x", top="#9A6B47", leg="#2B3442"):
    """Simple desk. Returns top surface height."""
    tm, lm = toon(f"{name}_top", top), toon(f"{name}_leg", leg)
    sx, sy = (d, w) if facing == "x" else (w, d)
    x, y = loc
    box(f"{name}_top", (sx, sy, 0.06), (x, y, h - 0.06), tm)
    for i, (a, b) in enumerate(((-1, -1), (-1, 1), (1, -1), (1, 1))):
        box(f"{name}_leg{i}", (0.06, 0.06, h - 0.06), (x + a * (sx / 2 - 0.06), y + b * (sy / 2 - 0.06), 0), lm)
    return h


def monitor(name, loc, z, w=0.6, h=0.38, facing="x", screen="#72C6BD", body="#1E2632", strength=1.0, stand=True):
    """Desktop monitor; returns (body, screen_plane). Screen plane is anchor-ready."""
    bm = toon(f"{name}_body", body)
    x, y = loc
    t = 0.05
    if stand:
        box(f"{name}_foot", (0.18, 0.22, 0.02) if facing == "x" else (0.22, 0.18, 0.02), (x, y, z), bm)
        box(f"{name}_neck", (0.04, 0.04, 0.16), (x, y, z), bm)
        zb = z + 0.12
    else:
        zb = z
    if facing == "x":
        b = box(f"{name}_body", (t, w, h), (x, y, zb), bm)
        s = plane(f"{name}_screen", w - 0.06, h - 0.06, (x + t / 2 + 0.004, y, zb + h / 2), emit(f"{name}_scr", screen, strength), "x")
    else:
        b = box(f"{name}_body", (w, t, h), (x, y, zb), bm)
        s = plane(f"{name}_screen", w - 0.06, h - 0.06, (x, y - t / 2 - 0.004, zb + h / 2), emit(f"{name}_scr", screen, strength), "y")
    return b, s


def chair(name, loc, facing="x", color="#4E7FD1"):
    """Office chair facing `facing` (seat back on the opposite side)."""
    m = toon(f"{name}_c", color)
    dk = toon(f"{name}_d", "#1E2632")
    x, y = loc
    cyl(f"{name}_base", 0.2, 0.04, (x, y, 0), dk, seg=10)
    cyl(f"{name}_post", 0.03, 0.38, (x, y, 0.04), dk, seg=8)
    box(f"{name}_seat", (0.42, 0.42, 0.08), (x, y, 0.42), m)
    bx, by = _xy(loc, -0.2, 0, facing)
    if facing == "x":
        box(f"{name}_back", (0.07, 0.42, 0.45), (bx, by, 0.5), m)
    else:
        box(f"{name}_back", (0.42, 0.07, 0.45), (bx, by, 0.5), m)


def stool(name, loc, color="#F2C06B"):
    m = toon(f"{name}_c", color)
    x, y = loc
    cyl(f"{name}_seat", 0.17, 0.07, (x, y, 0.42), m, seg=12)
    cyl(f"{name}_leg", 0.035, 0.42, (x, y, 0), toon(f"{name}_l", "#2B3442"), seg=8)


def plant(name, loc, scale=1.0, pot="#C7744F", leaf="#5FA36A"):
    x, y = loc
    s = scale
    cyl(f"{name}_pot", 0.16 * s, 0.26 * s, (x, y, 0), toon(f"{name}_pot", pot), seg=10, r2=0.2 * s)
    lm = toon(f"{name}_leaf", leaf)
    lm2 = toon(f"{name}_leaf2", "#3F7A4E")
    sphere(f"{name}_b1", 0.26 * s, (x, y, 0.42 * s), lm, seg=8, rings=5, scale=(1, 1, 0.9))
    sphere(f"{name}_b2", 0.18 * s, (x - 0.1 * s, y + 0.12 * s, 0.66 * s), lm2, seg=8, rings=5)
    sphere(f"{name}_b3", 0.15 * s, (x + 0.12 * s, y - 0.05 * s, 0.7 * s), lm, seg=8, rings=5)


def tall_plant(name, loc, scale=1.0):
    x, y = loc
    s = scale
    cyl(f"{name}_pot", 0.18 * s, 0.36 * s, (x, y, 0), toon(f"{name}_pot", "#E9E2D0"), seg=10, r2=0.2 * s)
    lm = toon(f"{name}_leaf", "#5FA36A")
    lm2 = toon(f"{name}_leaf2", "#3F7A4E")
    cyl(f"{name}_stem", 0.03 * s, 0.7 * s, (x, y, 0.36 * s), toon(f"{name}_stem", "#6E4A33"), seg=6)
    for i, (dx, dy, dz, r, m) in enumerate(((0, 0, 1.1, 0.28, lm), (0.14, -0.1, 0.9, 0.2, lm2),
                                            (-0.12, 0.12, 0.95, 0.22, lm2), (0.02, 0.05, 1.35, 0.18, lm))):
        sphere(f"{name}_l{i}", r * s, (x + dx * s, y + dy * s, dz * s), m, seg=7, rings=4, scale=(1, 1, 0.8))


def rug(name, loc, w, d, color="#8D6BD6", round_=False):
    x, y = loc
    m = toon(f"{name}_rug", color, shade=0.6)
    if round_:
        return cyl(f"{name}", w / 2, 0.015, (x, y, 0), m, seg=24, lines=False, smooth=False)
    return box(name, (w, d, 0.015), (x, y, 0), m, lines=False)


def lamp_post(name, loc, h=2.2, color="#2B3442", glow="#F2C06B"):
    x, y = loc
    m = toon(f"{name}_m", color)
    cyl(f"{name}_base", 0.14, 0.08, (x, y, 0), m, seg=10)
    cyl(f"{name}_pole", 0.04, h - 0.3, (x, y, 0.08), m, seg=8)
    head = cyl(f"{name}_head", 0.16, 0.26, (x, y, h - 0.24), emit(f"{name}_glow", glow, 1.0), seg=8, r2=0.12)
    cyl(f"{name}_cap", 0.2, 0.07, (x, y, h), m, seg=8, r2=0.06)
    vt.point_light(f"{name}_light", (x, y, h - 0.1), glow, energy=60, radius=0.15)
    return head


def bookshelf(name, loc, w=1.0, h=1.6, d=0.32, facing="x", wood="#6E4A33", books=None):
    x, y = loc
    wm = toon(f"{name}_w", wood)
    sx, sy = (d, w) if facing == "x" else (w, d)
    # back + sides + shelves
    if facing == "x":
        box(f"{name}_back", (0.04, w, h), (x - d / 2 + 0.02, y, 0), wm)
        for s in (-1, 1):
            box(f"{name}_side{s}", (d, 0.04, h), (x, y + s * (w / 2 - 0.02), 0), wm)
    else:
        box(f"{name}_back", (w, 0.04, h), (x, y + d / 2 - 0.02, 0), wm)
        for s in (-1, 1):
            box(f"{name}_side{s}", (0.04, d, h), (x + s * (w / 2 - 0.02), y, 0), wm)
    shelves = 4
    cols = books or ["#E2574C", "#F2C06B", "#72C6BD", "#E9E2D0", "#4E7FD1", "#8D6BD6"]
    k = 0
    for i in range(shelves + 1):
        z = i * (h - 0.04) / shelves
        box(f"{name}_sh{i}", (sx, sy, 0.04), (x, y, z), wm)
        if i < shelves:
            # books
            n = 5
            span = w - 0.12
            for j in range(n):
                if (i * 7 + j * 3) % 6 == 5:
                    continue
                bw = span / n * 0.8
                bh = (h / shelves) * (0.55 + 0.3 * (((i + 1) * (j + 2)) % 3) / 2)
                off = -span / 2 + (j + 0.5) * span / n
                c = toon(f"{name}_bk{k % len(cols)}", cols[k % len(cols)])
                k += 1
                if facing == "x":
                    box(f"{name}_b{i}_{j}", (d * 0.75, bw, bh), (x + 0.02, y + off, z + 0.04), c)
                else:
                    box(f"{name}_b{i}_{j}", (bw, d * 0.75, bh), (x + off, y - 0.02, z + 0.04), c)


def tripod_camera(name, loc, h=1.45, yaw=135.0, body="#1E2632"):
    """Camera on a tripod. yaw = direction the lens points (deg, 0 = +X).
    Returns the lens tip world position (for the REC-dot anchor) and body object."""
    x, y = loc
    m = toon(f"{name}_m", "#2B3442")
    for i in range(3):
        a = math.radians(yaw + 60 + i * 120)
        fx, fy = x + math.cos(a) * 0.32, y + math.sin(a) * 0.32
        mid = Vector(((x + fx) / 2, (y + fy) / 2, (h - 0.1) / 2))
        length = math.sqrt(0.32 ** 2 + (h - 0.1) ** 2)
        leg = cyl(f"{name}_leg{i}", 0.022, length, (0, 0, 0), m, seg=6)
        d = Vector((x - fx, y - fy, h - 0.1)).normalized()
        leg.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
        leg.location = (fx, fy, 0)
    cyl(f"{name}_head", 0.05, 0.08, (x, y, h - 0.1), m, seg=8)
    bm = toon(f"{name}_b", body)
    g = vt.group(f"{name}_g", (x, y, h - 0.02), yaw)
    b = box(f"{name}_body", (0.42, 0.24, 0.26), (0, 0, 0), bm)
    b.parent = g
    lens = cyl(f"{name}_lens", 0.09, 0.22, (0.2, 0, 0.13), toon(f"{name}_lens", "#3A4658"), seg=12, rot=(0, 90, 0))
    lens.parent = g
    glass = cyl(f"{name}_glass", 0.065, 0.01, (0.42, 0, 0.13), emit(f"{name}_glass", "#72C6BD", 0.8), seg=12, rot=(0, 90, 0))
    glass.parent = g
    top = box(f"{name}_top", (0.16, 0.12, 0.06), (-0.05, 0, 0.26), bm)
    top.parent = g
    vt.bpy.context.view_layer.update()
    return g, b


def speaker(name, loc, h=0.9, w=0.42, facing="x", color="#1E2632", cone="#566675"):
    x, y = loc
    m = toon(f"{name}_m", color)
    cm = toon(f"{name}_cone", cone)
    if facing == "x":
        b = box(f"{name}_box", (0.36, w, h), (x, y, 0), m)
        for i, (zz, r) in enumerate(((h * 0.68, w * 0.3), (h * 0.28, w * 0.2))):
            cyl(f"{name}_c{i}", r, 0.03, (x + 0.18, y, zz), cm, seg=16, rot=(0, 90, 0))
    else:
        b = box(f"{name}_box", (w, 0.36, h), (x, y, 0), m)
        for i, (zz, r) in enumerate(((h * 0.68, w * 0.3), (h * 0.28, w * 0.2))):
            cyl(f"{name}_c{i}", r, 0.03, (x, y - 0.18, zz), cm, seg=16, rot=(90, 0, 0))
    return b


def bench(name, loc, w=1.2, facing="x", wood="#9A6B47"):
    x, y = loc
    wm = toon(f"{name}_w", wood)
    mm = toon(f"{name}_m", "#2B3442")
    if facing == "x":
        box(f"{name}_seat", (0.4, w, 0.07), (x, y, 0.4), wm)
        box(f"{name}_back", (0.07, w, 0.36), (x - 0.18, y, 0.5), wm)
        for s in (-1, 1):
            box(f"{name}_leg{s}", (0.36, 0.06, 0.4), (x, y + s * (w / 2 - 0.1), 0), mm)
    else:
        box(f"{name}_seat", (w, 0.4, 0.07), (x, y, 0.4), wm)
        box(f"{name}_back", (w, 0.07, 0.36), (x, y + 0.18, 0.5), wm)
        for s in (-1, 1):
            box(f"{name}_leg{s}", (0.06, 0.36, 0.4), (x + s * (w / 2 - 0.1), y, 0), mm)


def easel(name, loc, facing="x", canvas_w=0.9, canvas_h=0.7, wood="#9A6B47", canvas="#E9E2D0", base_z=0.75):
    """A-frame easel holding a canvas; returns canvas plane (anchor-ready)."""
    x, y = loc
    wm = toon(f"{name}_w", wood)
    top = base_z + canvas_h + 0.25
    for s in (-1, 1):
        if facing == "x":
            leg = box(f"{name}_leg{s}", (0.05, 0.05, top), (x - 0.05, y + s * canvas_w * 0.36, 0), wm)
            leg.rotation_euler = (math.radians(-s * 8), math.radians(-6), 0)
        else:
            leg = box(f"{name}_leg{s}", (0.05, 0.05, top), (x + s * canvas_w * 0.36, y + 0.05, 0), wm)
            leg.rotation_euler = (math.radians(6), math.radians(s * 8), 0)
    if facing == "x":
        rear = box(f"{name}_rear", (0.05, 0.05, top * 0.95), (x - 0.35, y, 0), wm)
        rear.rotation_euler = (0, math.radians(18), 0)
        box(f"{name}_ledge", (0.14, canvas_w + 0.1, 0.05), (x + 0.02, y, base_z - 0.05), wm)
        box(f"{name}_cv", (0.04, canvas_w, canvas_h), (x + 0.0, y, base_z), toon(f"{name}_cv", canvas))
        s = plane(f"{name}_canvas", canvas_w - 0.04, canvas_h - 0.04, (x + 0.025, y, base_z + canvas_h / 2), toon(f"{name}_paint", canvas, shade=0.8), "x")
    else:
        rear = box(f"{name}_rear", (0.05, 0.05, top * 0.95), (x, y + 0.35, 0), wm)
        rear.rotation_euler = (math.radians(18), 0, 0)
        box(f"{name}_ledge", (canvas_w + 0.1, 0.14, 0.05), (x, y - 0.02, base_z - 0.05), wm)
        box(f"{name}_cv", (canvas_w, 0.04, canvas_h), (x, y, base_z), toon(f"{name}_cv", canvas))
        s = plane(f"{name}_canvas", canvas_w - 0.04, canvas_h - 0.04, (x, y - 0.025, base_z + canvas_h / 2), toon(f"{name}_paint", canvas, shade=0.8), "y")
    return s


def wall_panel(name, x0, y0, x1, y1, h, color="#3A4658", t=0.1, trim="#2B3442"):
    """A straight low wall / partition from (x0,y0) to (x1,y1)."""
    dx, dy = x1 - x0, y1 - y0
    L = math.hypot(dx, dy)
    ang = math.degrees(math.atan2(dy, dx))
    o = box(name, (L, t, h), ((x0 + x1) / 2, (y0 + y1) / 2, 0), toon(f"{name}_m", color), rot_z=ang)
    box(f"{name}_trim", (L + 0.02, t + 0.04, 0.06), ((x0 + x1) / 2, (y0 + y1) / 2, h), toon(f"{name}_t", trim), rot_z=ang)
    return o


def laptop(name, loc, z, facing="x", w=0.5, d=0.34, tilt=18, body="#B9C2CC", screen="#72C6BD"):
    """Open laptop on a surface at height z. Screen faces `facing`; returns (base, screen_plane, lid)."""
    x, y = loc
    bm = toon(f"{name}_b", body)
    rz = 0.0 if facing == "x" else -90.0
    g = vt.group(f"{name}_g", (x, y, z), rz)
    base = box(f"{name}_base", (d, w, 0.03), (0, 0, 0), bm)
    base.parent = g
    hinge = vt.group(f"{name}_hinge", (-d / 2, 0, 0.03))
    hinge.parent = g
    hinge.rotation_euler = (0, math.radians(-tilt), 0)
    lid = box(f"{name}_lid", (0.025, w, d * 0.95), (0, 0, 0), bm)
    lid.parent = hinge
    scr = plane(f"{name}_screen", w - 0.06, d * 0.95 - 0.06, (0.0135, 0, d * 0.95 / 2), emit(f"{name}_s", screen, 1.0), "x")
    scr.parent = hinge
    vt.bpy.context.view_layer.update()
    return base, scr, lid


def board(name, loc, w, h, z0, facing="y", frame="#6E4A33", surface="#C9A27A", legs=True):
    """Pin board / notice board on legs; returns the surface plane (anchor-ready)."""
    x, y = loc
    fm = toon(f"{name}_f", frame)
    if facing == "y":
        box(f"{name}_frame", (w + 0.1, 0.06, h + 0.1), (x, y, z0 - 0.05), fm)
        s = plane(f"{name}_surf", w, h, (x, y - 0.031, z0 + h / 2), toon(f"{name}_s", surface, shade=0.7), "y")
        if legs:
            for sx in (-1, 1):
                box(f"{name}_leg{sx}", (0.07, 0.07, z0), (x + sx * (w / 2 - 0.05), y + 0.02, 0), fm)
    else:
        box(f"{name}_frame", (0.06, w + 0.1, h + 0.1), (x, y, z0 - 0.05), fm)
        s = plane(f"{name}_surf", w, h, (x + 0.031, y, z0 + h / 2), toon(f"{name}_s", surface, shade=0.7), "x")
        if legs:
            for sy in (-1, 1):
                box(f"{name}_leg{sy}", (0.07, 0.07, z0), (x - 0.02, y + sy * (w / 2 - 0.05), 0), fm)
    return s


def disc_face(name, center, r, facing, mat):
    """Round face (clock / speaker cone) as a thin cylinder facing +X or -Y;
    returns the square quad plane enclosing it (invisible helper for anchors)."""
    x, y, z = center
    if facing == "x":
        d = cyl(f"{name}", r, 0.02, (x, y, z), mat, seg=32, rot=(0, 90, 0))
        q = plane(f"{name}_q", 2 * r, 2 * r, (x + 0.021, y, z), None, "x")
    else:
        d = cyl(f"{name}", r, 0.02, (x, y, z), mat, seg=32, rot=(90, 0, 0))
        q = plane(f"{name}_q", 2 * r, 2 * r, (x, y - 0.011, z), None, "y")
    q.hide_render = True
    return d, q


WALLS = {
    "brick": ("#A0735A", "#94684F", "#5E4536", 0.42, 0.16, 0.018),
    "stone": ("#C9BFAE", "#BDB29F", "#8E8371", 0.7, 0.32, 0.02),
    "plaster": ("#D9CDB8", "#D3C6B0", "#C4B69E", 4.0, 4.0, 0.0),
    "wood": ("#8A6347", "#7E5A40", "#5A3F2C", 4.0, 0.22, 0.012),
    "concrete": ("#8E959E", "#878E97", "#6C727B", 1.2, 0.6, 0.012),
}


def room_shell(style="brick", h=2.0, left=True, right=True, t=0.14, trim="#5E4536", left_len=4.0, right_len=4.0):
    """Back walls of the diorama: 'left' runs along the x=-2 edge (screen upper-left),
    'right' along the y=+2 edge (screen upper-right). Inset so the floor edges stay clean."""
    c1, c2, mort, bw, rh, ms = WALLS[style]
    m = vt.tex_mat(f"wall_{style}", c1, c2, mort, bw, rh, ms, vertical=True, kind="stone")
    tm = toon(f"trim_{style}", trim)
    e = 2.0 - t / 2 - 0.02
    out = {}
    if left:
        L = left_len
        out["left"] = box("wall_left", (t, L, h), (-e, 2.0 - 0.02 - L / 2, 0), m)
        box("wall_left_cap", (t + 0.06, L, 0.08), (-e, 2.0 - 0.02 - L / 2, h), tm)
    if right:
        L = right_len - (t if left else 0)
        out["right"] = box("wall_right", (L, t, h), (-2.0 + 0.02 + (t if left else 0) + L / 2, e, 0), m)
        box("wall_right_cap", (L, t + 0.06, 0.08), (-2.0 + 0.02 + (t if left else 0) + L / 2, e, h), tm)
    return out


def shelf_unit(name, loc, w=0.9, h=1.0, facing="x", wood="#7E5A40", items=None):
    """Wall shelf with books/boxes (facing x: on the left wall, y: on the right wall)."""
    x, y = loc
    wm = toon(f"{name}_w", wood)
    cols = items or ["#E2574C", "#F2C06B", "#72C6BD", "#E9E2D0", "#4E7FD1"]
    for i, z in enumerate((h * 0.55, h)):
        if facing == "x":
            box(f"{name}_b{i}", (0.28, w, 0.04), (x, y, z), wm)
        else:
            box(f"{name}_b{i}", (w, 0.28, 0.04), (x, y, z), wm)
        for j in range(4):
            if (i + j) % 3 == 2:
                continue
            c = toon(f"{name}_c{(i * 4 + j) % len(cols)}", cols[(i * 4 + j) % len(cols)])
            off = -w / 2 + 0.12 + j * (w - 0.2) / 3.4
            bh = 0.2 + 0.06 * ((i + j) % 2)
            if facing == "x":
                box(f"{name}_i{i}{j}", (0.2, 0.08, bh), (x, y + off, z + 0.04), c)
            else:
                box(f"{name}_i{i}{j}", (0.08, 0.2, bh), (x + off, y, z + 0.04), c)


def lantern(name, loc, z=0.0, s=1.0):
    x, y = loc
    m = toon(f"{name}_m", "#2B2F38", kind="metal")
    box(f"{name}_base", (0.2 * s, 0.2 * s, 0.04 * s), (x, y, z), m)
    box(f"{name}_glass", (0.16 * s, 0.16 * s, 0.22 * s), (x, y, z + 0.04 * s), emit(f"{name}_g", "#FFC870", 2.0))
    cyl(f"{name}_top", 0.13 * s, 0.08 * s, (x, y, z + 0.26 * s), m, seg=4, r2=0.02).rotation_euler = (0, 0, math.radians(45))
    vt.point_light(f"{name}_l", (x, y, z + 0.16 * s), "#FFC070", energy=25 * s, radius=0.1)
