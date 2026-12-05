"""Hero shots of the whole seeded district (marketing / OG image / trailer frames).
  blender -b --factory-startup -P art/blender/hero.py -- [--variant night|dusk|both] [--samples 160] [--size 2560x1440]
Builds every room script INTO one scene (room scripts run in 'hero mode': no reset,
no per-room render), puts each room on its plinth at its p.10 cell, adds the plaza,
a few vote towers and dashed open lots, then renders with the octane look plus a
tilt-shift depth of field and light volumetric haze.
Outputs docs/art/hero-octane-<variant>.png (the night one is also cropped to
public/world/og-world.png, 1200x630, by art/hero-post.mjs)."""
import os, sys, math, re, runpy
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy
from mathutils import Vector
import vt_scene as vt
import looks
import world_slabs_lib as W
from vt_scene import hex_rgb

ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
args = vt.parse_args()
VARIANTS = ["night", "dusk"] if args.get("variant", "both") == "both" else [args["variant"]]
SAMPLES = int(args.get("samples", 160))
RES = [int(v) for v in args.get("size", "2560x1440").split("x")]

# p.10 layout from src/db/seed-data.ts
src = open(os.path.join(ROOT, "src", "db", "seed-data.ts"), encoding="utf-8").read()
POS = {m[0]: (int(m[1]), int(m[2])) for m in re.findall(r'slug:\s*"([^"]+)",\s*x:\s*(-?\d+),\s*y:\s*(-?\d+)', src)}
NAMES = {"vestige": "Vestige", "breezedeploy": "breezedeploy", "vital": "VITAL", "colateral": "CoLateral",
         "novafront": "NovaFront", "hey-quad": "Hey Quad", "dollarvibeclub": "DollarVibeClub",
         "tommyyipxyz": "TOMMYYIPXYZ", "b2g-pomodoro": "B2G Pomodoro", "yiplabs": "YipLabs.be"}
TOWERS = {"tommyyipxyz": 2, "dollarvibeclub": 1, "breezedeploy": 1}
LOTS = [(3, 0), (3, 2), (1, 3), (-1, 2), (-2, 0), (0, -2), (2, -1), (-2, 1), (3, -1), (-1, 3)]


def cell_center(gx, gy, size=1):
    """Grid cell -> Blender XY of the tile centre (Blender +X = grid +x, Blender +Y = grid -y)."""
    return Vector(((gx + size / 2) * vt.TILE, -(gy + size / 2) * vt.TILE, 0))


def run_room(script, offset, lift=0.0):
    """Run a room script in hero mode and move everything it made to `offset`."""
    before = set(bpy.data.objects)
    real_begin, real_finish = vt.begin, vt.finish

    def hero_begin(tiles=1, floor=True, floor_style="pavers", floor_colors=None, **kw):
        vt.STATE["mats"] = {}
        vt.STATE["tiles"] = tiles
        vt.STATE["canvas_h"] = vt.CANVAS * tiles
        if floor:
            vt.make_floor(tiles, floor_style, floor_colors)

    vt.begin, vt.finish = hero_begin, (lambda *a, **k: None)
    try:
        runpy.run_path(script, run_name="__main__")
    finally:
        vt.begin, vt.finish = real_begin, real_finish
    new = [o for o in bpy.data.objects if o not in before]
    for o in new:
        if o.parent is None:
            o.location = o.location + offset + Vector((0, 0, lift))
    return new


def light_screens(objs):
    """Dark screens get their animated content from SVG on the live site; in the hero
    shot give them a soft lit screen colour instead of black."""
    for o in objs:
        if o.type != "MESH":
            continue
        for m in o.data.materials:
            if not m or not m.use_nodes or m.get("vt_lit"):
                continue
            em = next((n for n in m.node_tree.nodes if n.bl_idname == "ShaderNodeEmission"), None)
            if em is None:
                continue
            c = em.inputs["Color"].default_value
            if 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] < 0.03:
                em.inputs["Color"].default_value = (*hex_rgb("#3B6FB0"), 1)
                em.inputs["Strength"].default_value = 1.6
            m["vt_lit"] = True


def sign_text(objs, text):
    """Real 3D text on the room's lightbox sign (the live site draws it as SVG)."""
    face = next((o for o in objs if o.name.startswith("sign_face")), None)
    if face is None:
        return
    bpy.context.view_layer.update()
    mw = face.matrix_world
    centre = mw @ Vector((0, 0, 0))
    curve = bpy.data.curves.new(f"txt_{text}", "FONT")
    curve.body = text
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    curve.size = 0.27 if len(text) < 12 else 0.22
    curve.extrude = 0.004
    t = bpy.data.objects.new(f"txt_{text}", curve)
    bpy.context.scene.collection.objects.link(t)
    m = bpy.data.materials.new(f"txt_{text}")
    m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (1, 1, 1, 1)
    p.inputs["Emission Color"].default_value = (1, 1, 1, 1)
    p.inputs["Emission Strength"].default_value = 3.0
    curve.materials.append(m)
    # sign faces -Y (plane in XZ): text plane XY -> rotate 90deg about X
    t.rotation_euler = (math.radians(90), 0, 0)
    t.location = centre + Vector((0, -0.012, 0))


def plinth(center, layers, mat, edge_mat, hold, size=4.0):
    """Plinth body under a tile: `layers` x 28px, with a luminous top edge."""
    z_top = -0.004
    o = W.slab(f"plinth_{center.x}_{center.y}", -layers * W.H_SEG, z_top, mat, hold, size)
    o.location.x += center.x
    o.location.y += center.y
    h = size / 2
    for name, dims, loc in (("ef", (size, 0.025, 0.025), (0, -h, 0)), ("er", (0.025, size, 0.025), (h, 0, 0)),
                            ("eb", (size, 0.025, 0.025), (0, h, 0)), ("el", (0.025, size, 0.025), (-h, 0, 0))):
        vt.box(f"edge_{name}_{center.x}_{center.y}", dims, (center.x + loc[0], center.y + loc[1], -0.02), edge_mat, lines=False)


def lot(center, mat):
    """Dashed glowing outline of an open lot at ground level."""
    h = 1.85
    n = 7
    for side in range(4):
        for i in range(n):
            t0 = -h + (2 * h) * i / n
            L = (2 * h) / n * 0.55
            if side in (0, 2):
                y = -h if side == 0 else h
                vt.box(f"lot_{center.x}_{center.y}_{side}_{i}", (L, 0.05, 0.02), (center.x + t0 + L / 2, center.y + y, -W.H_SEG * 2 + 0.001), mat, lines=False)
            else:
                x = -h if side == 3 else h
                vt.box(f"lot_{center.x}_{center.y}_{side}_{i}", (0.05, L, 0.02), (center.x + x, center.y + t0 + L / 2, -W.H_SEG * 2 + 0.001), mat, lines=False)


def build(variant):
    looks.set_look("octane")
    vt.begin(tiles=1, floor=False, lines=False)  # camera/look/lights get replaced below
    sc = bpy.context.scene
    looks.render_settings(sc, SAMPLES)
    sc.render.film_transparent = False
    sc.render.resolution_x, sc.render.resolution_y = RES
    sc.cycles.volume_step_rate = 4.0
    sc.cycles.volume_bounces = 0

    # --- world: navy gradient backdrop (dusk: warm horizon)
    w = sc.world
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    nt.links.new(sep.outputs[2], ramp.inputs["Fac"])
    if variant == "night":
        ramp.color_ramp.elements[0].color = (*hex_rgb("#0A0E15"), 1)
        ramp.color_ramp.elements[1].color = (*hex_rgb("#1B2740"), 1)
        bg.inputs[1].default_value = 0.35
    else:
        ramp.color_ramp.elements[0].color = (*hex_rgb("#1B1F33"), 1)
        e = ramp.color_ramp.elements.new(0.55)
        e.color = (*hex_rgb("#E89A6B"), 1)
        ramp.color_ramp.elements[1].color = (*hex_rgb("#5C6FA8"), 1)
        bg.inputs[1].default_value = 0.7
    nt.links.new(ramp.outputs["Color"], bg.inputs[0])
    nt.links.new(bg.outputs[0], out.inputs["Surface"])

    # --- lights: replace the tile rig with a variant rig
    for o in list(sc.objects):
        if o.type == "LIGHT":
            bpy.data.objects.remove(o)
    if variant == "night":
        looks._sun(sc, "moon", (1.0, 0.8, -0.9), 0.5, "#AFC3FF", 6.0)
        looks._sun(sc, "fill", (-1.0, -0.7, -0.35), 0.25, "#8FA6E0", 25.0, shadow=False)
    else:
        looks._sun(sc, "sun", (1.0, 0.55, -0.45), 3.2, "#FFB27A", 3.0)
        looks._sun(sc, "fill", (-1.0, -0.7, -0.35), 0.8, "#9DB4FF", 25.0, shadow=False)

    # --- ground
    g = bpy.data.materials.new("ground")
    g.use_nodes = True
    p = g.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*hex_rgb("#0E1420" if variant == "night" else "#2A2B3A"), 1)
    p.inputs["Roughness"].default_value = 0.22
    p.inputs["Coat Weight"].default_value = 0.6
    vt.box("ground", (300, 300, 0.02), (4, -4, -2 * W.H_SEG - 0.02), g, lines=False)

    # --- plinth materials
    pm = bpy.data.materials.new("plinth_glass")
    pm.use_nodes = True
    pp = pm.node_tree.nodes.get("Principled BSDF")
    pp.inputs["Base Color"].default_value = (*hex_rgb("#161D29"), 1)
    pp.inputs["Roughness"].default_value = 0.12
    pp.inputs["Coat Weight"].default_value = 1.0
    edge = vt.emit("plinth_edge", "#FFE3B8", 4.0)
    lotm = vt.emit("lot_edge", "#FFE7C2", 3.0)
    hold = bpy.data.materials.new("plinth_hidden")  # never visible (covered by floors)
    hold.use_nodes = True

    # --- rooms
    for slug, (gx, gy) in POS.items():
        c = cell_center(gx, gy)
        n = TOWERS.get(slug, 0)
        lift = n * W.H_SEG
        objs = run_room(os.path.join(HERE, "rooms", f"{slug}.py"), c, lift)
        sign_text(objs, NAMES[slug])
        light_screens(objs)
        plinth(c + Vector((0, 0, lift)), 2 + n, pm, edge, hold)
    # --- plaza (2x2)
    pc = cell_center(0, 0, 2)
    run_room(os.path.join(HERE, "rooms", "plaza.py"), pc)
    plinth(pc, 2, pm, edge, hold, size=8.0)
    for gx, gy in LOTS:
        lot(cell_center(gx, gy), lotm)

    # --- haze: a large low-density volume
    vol = bpy.data.materials.new("haze")
    vol.use_nodes = True
    vn = vol.node_tree
    vn.nodes.remove(vn.nodes.get("Principled BSDF"))
    pv = vn.nodes.new("ShaderNodeVolumePrincipled")
    pv.inputs["Density"].default_value = 0.006 if variant == "night" else 0.009
    pv.inputs["Color"].default_value = (*hex_rgb("#C9D6FF" if variant == "night" else "#FFD2B0"), 1)
    pv.inputs["Anisotropy"].default_value = 0.4
    vn.links.new(pv.outputs[0], vn.nodes.get("Material Output").inputs["Volume"])
    vt.box("haze", (80, 80, 14), (4, -4, -1.5), vol, lines=False)

    # --- camera: long lens, same dimetric angle, tilt-shift DOF
    cam = sc.camera
    cd = cam.data
    cd.type = "PERSP"
    cd.lens = 70
    cd.sensor_fit = "HORIZONTAL"
    cd.sensor_width = 36
    cam.rotation_euler = (math.radians(58), 0, math.radians(45))
    target = Vector((4.6, -4.6, 0.6))
    fwd = cam.rotation_euler.to_matrix() @ Vector((0, 0, -1))
    dist = 58.0
    cam.location = target - fwd * dist
    cd.clip_end = 400
    cd.dof.use_dof = True
    cd.dof.focus_distance = dist
    cd.dof.aperture_fstop = 0.9
    cd.dof.aperture_blades = 7
    return sc


for variant in VARIANTS:
    sc = build(variant)
    out = os.path.join(ROOT, "docs", "art", f"hero-octane-{variant}.png")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    sc.render.image_settings.color_mode = "RGB"
    sc.render.filepath = out
    bpy.ops.render.render(write_still=True)
    print(f"[hero] wrote {out}")
