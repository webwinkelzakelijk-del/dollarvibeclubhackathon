"""
Vibe Tribe shared Blender scene builder.

ONE camera, ONE sun, ONE world and ONE toon/ink look for every asset.
Every room script imports this module, calls `begin()`, builds props with the
helpers below, then calls `finish(slug)` which renders the PNG and writes the
anchors JSON (projected 2D positions the SVG overlays animate on top of).

World units: one room tile is TILE x TILE (4 x 4) units, centred on the origin.
  x = -2 edge -> upper-left floor edge on screen, y = +2 edge -> upper-right edge.
  Back corner (-2, +2) is the diamond's TOP vertex, front corner (+2, -2) the BOTTOM.
Camera: orthographic, rotation (60, 0, 45) -> true 2:1 dimetric.
Canvas: 512 x 512 canvas units (rendered at RENDER_SCALE x for crispness).
Floor diamond: top (256,256) right (512,384) bottom (256,512) left (0,384).
Light: from the upper-left of the screen; shadows fall down-right (world +X).
"""
import bpy
import bmesh
import json
import math
import os
import sys
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view
import looks

TILE = 4.0
CANVAS = 512            # canvas units for one room
RENDER_SCALE = 2        # rendered pixels per canvas unit
SQRT2 = math.sqrt(2.0)

# ---------------------------------------------------------------- palette ----
def hex_rgb(h):
    h = h.lstrip("#")
    srgb = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    # sRGB -> linear (Blender colour sockets are scene-linear)
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb)


PAL = {
    "canvas": "#10151D",
    "outline": "#F4F1E9",
    "signs": "#F2C06B",
    "screens": "#72C6BD",
    "shadows": "#566675",
    "ink": "#141B26",
    "floor": "#2A3442",
    "floor2": "#323E4E",
    "wall": "#3A4658",
    "wood": "#9A6B47",
    "wood_dark": "#6E4A33",
    "metal": "#8A97A6",
    "dark": "#1E2632",
    "cream": "#E9E2D0",
    "plant": "#5FA36A",
    "plant_dark": "#3F7A4E",
    "pot": "#C7744F",
    "red": "#E2574C",
    "pink": "#E98AA8",
    "blue": "#4E7FD1",
    "purple": "#8D6BD6",
    "orange": "#F08A3C",
}

ARGS = {}


def parse_args():
    argv = sys.argv
    if "--" in argv:
        rest = argv[argv.index("--") + 1:]
        for i in range(0, len(rest) - 1, 2):
            ARGS[rest[i].lstrip("-")] = rest[i + 1]
    looks.set_look(ARGS.get("look", "octane"))
    return ARGS


# ------------------------------------------------------------------ setup ----
STATE = {"anchors": {}, "mainframe": [], "tiles": 1, "mats": {}, "mask": []}


def begin(tiles=1, floor=True, floor_style="pavers", floor_colors=None, center_y=None, lines=True, canvas_h=None):
    """Reset the scene and build the shared camera, lights, world and render settings.
    tiles=1 -> 512 canvas room; tiles=2 -> 1024 canvas plaza (2x2 tiles)."""
    parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    STATE["anchors"] = {}
    STATE["mainframe"] = []
    STATE["mask"] = []
    STATE["tiles"] = tiles
    STATE["canvas_h"] = canvas_h or CANVAS * tiles
    STATE["mats"] = {}
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"

    # --- render
    sc.render.engine = "BLENDER_EEVEE"
    px = CANVAS * tiles * RENDER_SCALE
    if "res" in ARGS:
        px = int(ARGS["res"])
    sc.render.resolution_x = px
    sc.render.resolution_y = round(px * STATE["canvas_h"] / (CANVAS * tiles))
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.image_settings.color_depth = "8"
    sc.render.filter_size = 1.0
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0.0
    sc.view_settings.gamma = 1.0
    ee = sc.eevee
    ee.taa_render_samples = 32
    for attr, val in (("use_shadows", True), ("shadow_ray_count", 2), ("shadow_step_count", 8),
                      ("use_raytracing", False), ("shadow_resolution_scale", 1.0)):
        if hasattr(ee, attr):
            try:
                setattr(ee, attr, val)
            except Exception:
                pass

    # --- look: engine, grade, world (see looks.py)
    looks.render_settings(sc, int(ARGS["samples"]) if "samples" in ARGS else None)
    looks.world(sc)

    # --- camera
    cam_data = bpy.data.cameras.new("VT_Cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = TILE * tiles * SQRT2
    cam_data.sensor_fit = "HORIZONTAL"  # ortho_scale spans the canvas WIDTH
    cam_data.clip_start = 0.1
    cam_data.clip_end = 200
    cam = bpy.data.objects.new("VT_Cam", cam_data)
    sc.collection.objects.link(cam)
    rot = (math.radians(60), 0.0, math.radians(45))
    cam.rotation_euler = rot
    m = cam.rotation_euler.to_matrix()
    up = m @ Vector((0, 1, 0))
    fwd = m @ Vector((0, 0, -1))
    # The floor centre sits 1/4 canvas below the image centre -> shift camera up.
    # center_y = canvas y of the floor centre (rooms: 3/4 of the canvas height)
    cy = (0.75 * CANVAS * tiles) if center_y is None else center_y
    offset = cam_data.ortho_scale * (cy - STATE["canvas_h"] / 2) / (CANVAS * tiles)
    cam.location = up * offset - fwd * 60.0
    sc.camera = cam

    # --- shared light rig: key from the upper left, shadows fall down-right (world +X)
    looks.light_rig(sc)

    # --- Freestyle ink lines
    sc.render.use_freestyle = bool(lines) and not looks.is_octane()
    sc.render.line_thickness_mode = "ABSOLUTE"
    sc.render.line_thickness = 1.0
    vl = sc.view_layers[0]
    vl.use_freestyle = True
    fs = vl.freestyle_settings
    fs.crease_angle = math.radians(121)
    fs.use_culling = False
    for ls in list(fs.linesets):
        fs.linesets.remove(ls)
    # (lines are configured in _setup_lines once collections exist)

    # collections: props get lines, "noline" collection does not
    props = bpy.data.collections.new("VT_Props")
    sc.collection.children.link(props)
    noline = bpy.data.collections.new("VT_NoLine")
    sc.collection.children.link(noline)
    STATE["props"] = props
    STATE["noline"] = noline
    _setup_lines()

    if floor:
        make_floor(tiles, floor_style, floor_colors)
    return sc


def _setup_lines():
    sc = bpy.context.scene
    fs = sc.view_layers[0].freestyle_settings
    S = RENDER_SCALE

    def lineset(name, color, thick, **sel):
        ls = fs.linesets.new(name)
        ls.select_by_visibility = True
        ls.visibility = "VISIBLE"
        ls.select_by_edge_types = True
        ls.select_by_collection = True
        ls.collection = STATE["props"]
        ls.collection_negation = "INCLUSIVE"
        for k in ("select_silhouette", "select_border", "select_crease", "select_external_contour",
                  "select_material_boundary", "select_contour", "select_suggestive_contour",
                  "select_ridge_valley", "select_edge_mark"):
            setattr(ls, k, False)
        for k, v in sel.items():
            setattr(ls, k, v)
        st = ls.linestyle
        st.color = hex_rgb(color)
        st.thickness = thick * S
        st.thickness_position = "CENTER"
        st.caps = "ROUND"
        st.chaining = "PLAIN"
        st.use_chaining = True
        return ls

    # concept-10: soft, thin, warm-dark contour lines only (no heavy ink)
    ls = lineset("ink", "#2A2430", 0.9, select_silhouette=True, select_border=True, select_crease=True,
                 select_external_contour=True)
    ls.linestyle.alpha = 0.55


# --------------------------------------------------------------- materials ---
# Concept-10 look: soft (eased) toon ramp, cool shadow tint, gentle painterly
# mottling from object-space noise. Every material is an emission of the final
# colour so palette values come out exactly (Standard view transform).
SHADOW_TINT = "#7F8CB8"


def _kind_for(name):
    n = name.lower()
    if any(k in n for k in ("leaf", "plant", "grass", "tree", "bush", "hedge")):
        return "foliage"
    if any(k in n for k in ("rug", "cushion", "mat_", "cloth", "seat", "fabric", "carpet")):
        return "soft"
    if any(k in n for k in ("gold", "brass", "metal", "chrome", "steel", "rod", "pole")):
        return "metal"
    if any(k in n for k in ("floor", "stone", "marble", "paver", "slab", "earth", "brick")):
        return "stone"
    return "prop"


def _soft_shader(nt, lit_socket, shade=0.5, tint=SHADOW_TINT, mottle=0.12, kind="prop", bump=None):
    if looks.is_octane():
        if mottle > 0:
            tc = nt.nodes.new("ShaderNodeTexCoord")
            noise = nt.nodes.new("ShaderNodeTexNoise")
            noise.inputs["Scale"].default_value = 6.0
            nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
            mr = nt.nodes.new("ShaderNodeMapRange")
            mr.inputs["To Min"].default_value = 1.0 - mottle * 0.7
            mr.inputs["To Max"].default_value = 1.0 + mottle * 0.4
            nt.links.new(noise.outputs["Fac"], mr.inputs["Value"])
            mul = nt.nodes.new("ShaderNodeMix")
            mul.data_type = "RGBA"
            mul.blend_type = "MULTIPLY"
            mul.inputs[0].default_value = 1.0
            nt.links.new(lit_socket, mul.inputs[6])
            nt.links.new(mr.outputs["Result"], mul.inputs[7])
            lit_socket = mul.outputs[2]
        return looks.physical(nt, lit_socket, kind, bump)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
    diff.inputs["Color"].default_value = (1, 1, 1, 1)
    s2r = nt.nodes.new("ShaderNodeShaderToRGB")
    nt.links.new(diff.outputs[0], s2r.inputs[0])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "EASE"
    els = ramp.color_ramp.elements
    els[0].position = 0.02
    els[0].color = (0, 0, 0, 1)
    els[1].position = 0.62
    els[1].color = (1, 1, 1, 1)
    e = els.new(0.16)
    e.color = (0.42, 0.42, 0.42, 1)
    e = els.new(0.34)
    e.color = (0.78, 0.78, 0.78, 1)
    nt.links.new(s2r.outputs["Color"], ramp.inputs["Fac"])
    # painterly mottling
    if mottle > 0:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 7.0
        noise.inputs["Detail"].default_value = 3.0
        nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.inputs["To Min"].default_value = 1.0 - mottle
        mr.inputs["To Max"].default_value = 1.0 + mottle * 0.6
        nt.links.new(noise.outputs["Fac"], mr.inputs["Value"])
        mul = nt.nodes.new("ShaderNodeMix")
        mul.data_type = "RGBA"
        mul.blend_type = "MULTIPLY"
        mul.inputs[0].default_value = 1.0
        nt.links.new(lit_socket, mul.inputs[6])
        nt.links.new(mr.outputs["Result"], mul.inputs[7])
        lit_socket = mul.outputs[2]
    sh = nt.nodes.new("ShaderNodeMix")
    sh.data_type = "RGBA"
    sh.blend_type = "MULTIPLY"
    sh.inputs[0].default_value = 1.0
    nt.links.new(lit_socket, sh.inputs[6])
    t = hex_rgb(tint)
    sh.inputs[7].default_value = (t[0] * shade * 1.6, t[1] * shade * 1.6, t[2] * shade * 1.6, 1)
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MIX"
    nt.links.new(ramp.outputs["Color"], mix.inputs[0])
    nt.links.new(sh.outputs[2], mix.inputs[6])
    nt.links.new(lit_socket, mix.inputs[7])
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 1.0
    nt.links.new(mix.outputs[2], em.inputs["Color"])
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    return mix


ROUGH = {"prop": 0.45, "stone": 0.8, "foliage": 0.7, "metal": 0.3, "soft": 0.9}


def gltf_mat(name, color, kind="prop", emission=None, strength=1.0):
    """Plain Principled material (exports 1:1 to glTF)."""
    key = ("gltf", name)
    if key in STATE["mats"]:
        return STATE["mats"][key]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*hex_rgb(color), 1)
    p.inputs["Roughness"].default_value = ROUGH.get(kind, 0.5)
    p.inputs["Metallic"].default_value = 0.8 if kind == "metal" else 0.0
    if emission:
        p.inputs["Emission Color"].default_value = (*hex_rgb(emission), 1)
        p.inputs["Emission Strength"].default_value = strength
    STATE["mats"][key] = m
    return m


def toon(name, color, shade=0.5, tint=SHADOW_TINT, mottle=0.1, kind=None):
    """Soft toon material with a cool shadow tint and painterly mottling."""
    if looks.is_gltf():
        return gltf_mat(f"M_{name}", color, kind or _kind_for(name))
    key = ("toon", name)
    if key in STATE["mats"]:
        return STATE["mats"][key]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    rgb = nt.nodes.new("ShaderNodeRGB")
    rgb.outputs[0].default_value = (*hex_rgb(color), 1)
    _soft_shader(nt, rgb.outputs[0], shade, tint, mottle, kind or _kind_for(name))
    STATE["mats"][key] = mat
    return mat


def emit(name, color, strength=1.0):
    """Unlit emissive material (screens, bulbs, signs)."""
    if looks.is_gltf():
        return gltf_mat(f"E_{name}", color, "prop", emission=color, strength=strength)
    key = ("emit", name)
    if key in STATE["mats"]:
        return STATE["mats"][key]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*hex_rgb(color), 1)
    em.inputs["Strength"].default_value = strength * (2.6 if looks.is_octane() else 1.0)
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    STATE["mats"][key] = mat
    return mat


FLOOR_STYLES = {
    # style: (colour1, colour2, mortar, brick width, row height, mortar size, scale, mapping scale)
    "pavers": ("#DCD2BF", "#CFC4AE", "#A39680", 0.78, 0.7, 0.018, 1.0, (1, 1, 1)),
    "planks": ("#B58A5E", "#A87C52", "#6E4E33", 1.8, 0.3, 0.012, 1.0, (1, 1, 1)),
    "mat": ("#3C4350", "#383F4B", "#2A3039", 1.0, 1.0, 0.01, 1.0, (1, 1, 1)),
    "grass": ("#7FA65A", "#76A052", "#6A944A", 1.0, 1.0, 0.0, 1.0, (1, 1, 1)),
    "stone": ("#D3CBBE", "#C7BEAF", "#9A8F7E", 1.3, 0.65, 0.02, 1.0, (1, 1, 1)),
    "concrete": ("#DEDAD2", "#D6D1C8", "#BEB7AB", 1.0, 1.0, 0.008, 1.0, (1, 1, 1)),
    "oak": ("#C9A27A", "#C09872", "#9C7A58", 1.6, 0.25, 0.006, 1.0, (1, 1, 1)),
}


def tex_mat(name, c1, c2, mortar, bw=1.0, rh=1.0, ms=0.02, scale=1.0, mscale=(1, 1, 1), shade=0.55, mottle=0.12, offset=0.5, vertical=False, kind="stone"):
    if looks.is_gltf():
        return gltf_mat(f"M_{name}", c1, kind)
    key = ("tex", name)
    if key in STATE["mats"]:
        return STATE["mats"][key]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = mscale
    if vertical:  # walls: wrap the 2D pattern as (x - y, z)
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(tc.outputs["Object"], sep.inputs[0])
        sub = nt.nodes.new("ShaderNodeMath")
        sub.operation = "SUBTRACT"
        nt.links.new(sep.outputs[0], sub.inputs[0])
        nt.links.new(sep.outputs[1], sub.inputs[1])
        comb = nt.nodes.new("ShaderNodeCombineXYZ")
        nt.links.new(sub.outputs[0], comb.inputs[0])
        nt.links.new(sep.outputs[2], comb.inputs[1])
        nt.links.new(comb.outputs[0], mapping.inputs["Vector"])
    else:
        nt.links.new(tc.outputs["Object"], mapping.inputs["Vector"])
    tex = nt.nodes.new("ShaderNodeTexBrick")
    tex.offset = offset
    tex.inputs["Scale"].default_value = scale
    tex.inputs["Brick Width"].default_value = bw
    tex.inputs["Row Height"].default_value = rh
    tex.inputs["Mortar Size"].default_value = ms
    tex.inputs["Mortar Smooth"].default_value = 0.2
    tex.inputs["Bias"].default_value = 0.0
    tex.inputs["Color1"].default_value = (*hex_rgb(c1), 1)
    tex.inputs["Color2"].default_value = (*hex_rgb(c2), 1)
    tex.inputs["Mortar"].default_value = (*hex_rgb(mortar), 1)
    nt.links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
    _soft_shader(nt, tex.outputs["Color"], shade, SHADOW_TINT, mottle, kind, tex.outputs["Fac"])
    STATE["mats"][key] = mat
    return mat


def floor_mat(style, c1=None, c2=None, tiles=1):
    s = FLOOR_STYLES.get(style, FLOOR_STYLES["pavers"])
    a, b, mortar, bw, rh, ms, scale, msc = s
    return tex_mat(f"VT_Floor_{style}", c1 or a, c2 or b, mortar, bw, rh, ms, scale, msc, shade=0.55, mottle=0.14)


# ------------------------------------------------------------------ meshes ---
def _link(obj, lines=True):
    (STATE["props"] if lines else STATE["noline"]).objects.link(obj)
    return obj


def _mesh_obj(name, bm, mat, lines=True, smooth=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    if mat is not None:
        if isinstance(mat, (list, tuple)):
            for m in mat:
                me.materials.append(m)
        else:
            me.materials.append(mat)
    return _link(obj, lines)


def make_floor(tiles=1, style="planks", colors=None):
    c1, c2 = colors or (None, None)
    size = TILE * tiles
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=size / 2)
    obj = _mesh_obj("VT_Floor", bm, floor_mat(style, c1, c2, tiles), lines=False)
    return obj


def box(name, size, loc=(0, 0, 0), mat=None, rot_z=0.0, lines=True):
    """Axis box; loc = centre of the BOTTOM face; size = (sx, sy, sz)."""
    sx, sy, sz = size
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * sx, v.co.y * sy, (v.co.z + 0.5) * sz))
    obj = _mesh_obj(name, bm, mat, lines)
    obj.location = loc
    obj.rotation_euler = (0, 0, math.radians(rot_z))
    bevel(obj, min(sx, sy, sz))
    return obj


def bevel(obj, smallest=1.0):
    """Octane look: soft bevelled edges catch the key light."""
    if not looks.is_octane() or smallest < 0.03:
        return
    m = obj.modifiers.new("bevel", "BEVEL")
    m.width = min(0.025, smallest * 0.18)
    m.segments = 2
    m.limit_method = "ANGLE"
    m.harden_normals = False


def cyl(name, r, h, loc=(0, 0, 0), mat=None, seg=16, r2=None, rot=(0, 0, 0), lines=True, smooth=True):
    """Cylinder / cone frustum standing on loc (bottom centre). r2 = top radius."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg,
                          radius1=r, radius2=r if r2 is None else r2, depth=h)
    for v in bm.verts:
        v.co.z += h / 2
    obj = _mesh_obj(name, bm, mat, lines, smooth=False)
    if smooth:
        me = obj.data
        for p in me.polygons:
            # smooth the sides only (caps stay flat)
            p.use_smooth = abs(p.normal.z) < 0.5
    obj.location = loc
    obj.rotation_euler = tuple(math.radians(a) for a in rot)
    return obj


def sphere(name, r, loc=(0, 0, 0), mat=None, seg=16, rings=8, scale=(1, 1, 1), lines=True):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    obj = _mesh_obj(name, bm, mat, lines, smooth=True)
    obj.location = loc
    obj.scale = scale
    return obj


def poly_prism(name, pts, h, loc=(0, 0, 0), mat=None, axis="z", rot_z=0.0, lines=True):
    """Extrude a 2D polygon (list of (u,v)) by h. axis='z': polygon in XY, extruded up.
    axis='y': polygon in XZ plane (u=x, v=z), extruded along +y (thickness h, centred)."""
    bm = bmesh.new()
    verts = []
    for u, v in pts:
        if axis == "z":
            verts.append(bm.verts.new((u, v, 0)))
        elif axis == "y":
            verts.append(bm.verts.new((u, -h / 2, v)))
        else:  # 'x': polygon in YZ plane (u=y, v=z), extruded along +x
            verts.append(bm.verts.new((-h / 2, u, v)))
    f = bm.faces.new(verts)
    vec = {"z": (0, 0, h), "y": (0, h, 0), "x": (h, 0, 0)}[axis]
    res = bmesh.ops.extrude_face_region(bm, geom=[f])
    nv = [g for g in res["geom"] if isinstance(g, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=nv, vec=vec)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = _mesh_obj(name, bm, mat, lines)
    obj.location = loc
    obj.rotation_euler = (0, 0, math.radians(rot_z))
    return obj


def arch_pts(w, h, thick, seg=16):
    """Outline of a rounded arch (outer minus inner) as a closed polygon in (u,v)."""
    r_out = w / 2
    r_in = w / 2 - thick
    leg_h = h - r_out
    pts = [(-r_out, 0)]
    for i in range(seg + 1):
        a = math.pi - math.pi * i / seg
        pts.append((r_out * math.cos(a), leg_h + r_out * math.sin(a)))
    pts.append((r_out, 0))
    pts.append((r_in, 0))
    for i in range(seg + 1):
        a = math.pi * i / seg
        pts.append((r_in * math.cos(a), leg_h + r_in * math.sin(a)))
    pts.append((-r_in, 0))
    return pts


def plane(name, w, h, loc, mat, facing="x", lines=False):
    """A thin vertical (or flat) quad. facing: 'x' -> plane in YZ facing +X,
    'y' -> plane in XZ facing -Y, 'z' -> horizontal. loc = centre."""
    bm = bmesh.new()
    if facing == "x":
        co = [(0, -w / 2, -h / 2), (0, w / 2, -h / 2), (0, w / 2, h / 2), (0, -w / 2, h / 2)]
    elif facing == "y":
        co = [(-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2)]
    else:
        co = [(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)]
    vs = [bm.verts.new(c) for c in co]
    f = bm.faces.new(vs)
    uv = bm.loops.layers.uv.new("UVMap")  # 0..1 quad UVs (bl, br, tr, tl) for sign/logo faces
    for loop, t in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop[uv].uv = t
    obj = _mesh_obj(name, bm, mat, lines)
    obj.location = loc
    return obj


def parent(child, par):
    child.parent = par
    return child


def group(name, loc=(0, 0, 0), rot_z=0.0):
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    e.location = loc
    e.rotation_euler = (0, 0, math.radians(rot_z))
    return e


def point_light(name, loc, color="#F2C06B", energy=40.0, radius=0.2):
    d = bpy.data.lights.new(name, "POINT")
    d.energy = energy
    d.color = hex_rgb(color)
    d.shadow_soft_size = radius
    o = bpy.data.objects.new(name, d)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    return o


# ------------------------------------------------------------- projection ----
def canvas_size():
    return CANVAS * STATE["tiles"]


def project(world_co):
    """World point -> canvas units (x right, y down), 512 (or 1024) canvas."""
    sc = bpy.context.scene
    bpy.context.view_layer.update()
    v = world_to_camera_view(sc, sc.camera, Vector(world_co))
    W = canvas_size()
    H = STATE.get("canvas_h", W)
    return (round(v.x * W, 2), round((1.0 - v.y) * H, 2))


def world_corners(obj):
    bpy.context.view_layer.update()
    return [obj.matrix_world @ Vector(c) for c in obj.bound_box]


def anchor_point(name, world_co):
    x, y = project(world_co)
    STATE["anchors"][name] = {"type": "point", "x": x, "y": y}


def anchor_quad(name, obj_or_corners, mask_obj=None):
    """Record a planar rectangle as an affine frame: origin = top-left corner,
    u = vector to top-right, v = vector to bottom-left (canvas units).
    Overlays use matrix(ux uy vx vy ox oy) to place a unit-square drawing on it."""
    if isinstance(obj_or_corners, bpy.types.Object):
        obj = obj_or_corners
        bpy.context.view_layer.update()
        me = obj.data
        pts = [obj.matrix_world @ v.co for v in me.vertices][:4]
        m = mask_obj if mask_obj is not None else obj
        if m not in STATE["mask"]:
            STATE["mask"].append(m)
    else:
        pts = [Vector(p) for p in obj_or_corners]
    pp = [project(p) for p in pts]
    # top-left = smallest (x + y*?) heuristics: sort by screen y then x
    # Expect pts in order bl, br, tr, tl (as created by plane()).
    bl, br, tr, tl = pp
    STATE["anchors"][name] = {
        "type": "quad",
        "o": tl,
        "u": (round(tr[0] - tl[0], 3), round(tr[1] - tl[1], 3)),
        "v": (round(bl[0] - tl[0], 3), round(bl[1] - tl[1], 3)),
    }


def mask(*objs):
    """Objects whose VISIBLE pixels form the overlay mask (screens etc.)."""
    STATE["mask"].extend(o for o in objs if o not in STATE["mask"])


def _render_mask(path):
    """Second pass: masked objects in white, everything else holdout, no lines.
    The overlay layer uses it so drawings on screens are hidden by props in front."""
    sc = bpy.context.scene
    hold = bpy.data.materials.new("VT_Holdout")
    hold.use_nodes = True
    nt = hold.node_tree
    nt.nodes.clear()
    o = nt.nodes.new("ShaderNodeOutputMaterial")
    h = nt.nodes.new("ShaderNodeHoldout")
    nt.links.new(h.outputs[0], o.inputs["Surface"])
    white = emit("VT_MaskWhite", "#FFFFFF", 1.0)
    for ob in sc.objects:
        if ob.type != "MESH":
            continue
        m = white if ob in STATE["mask"] else hold
        ob.data.materials.clear()
        ob.data.materials.append(m)
    sc.render.use_freestyle = False
    sc.render.engine = "BLENDER_EEVEE"  # mask pass needs no path tracing
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0.0
    sc.compositing_node_group = None
    sc.render.resolution_x = canvas_size()
    sc.render.resolution_y = STATE["canvas_h"]
    sc.eevee.taa_render_samples = 8
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def mainframe(*objs):
    STATE["mainframe"].extend(objs)


def _mainframe_box():
    xs, ys = [], []
    for o in STATE["mainframe"]:
        for c in world_corners(o):
            x, y = project(c)
            xs.append(x)
            ys.append(y)
    if not xs:
        return None
    pad = 4
    x0, y0 = max(0, math.floor(min(xs) - pad)), max(0, math.floor(min(ys) - pad))
    x1, y1 = min(canvas_size(), math.ceil(max(xs) + pad)), min(STATE["canvas_h"], math.ceil(max(ys) + pad))
    w, h = max(24, x1 - x0), max(24, y1 - y0)
    return {"x": x0, "y": y0, "w": min(256, w), "h": min(256, h)}


# ------------------------------------------------------------------ output ---
def finish(slug, out_dir=None):
    here = os.path.dirname(os.path.abspath(__file__))
    out_dir = out_dir or ARGS.get("out") or os.path.join(here, "..", "renders")
    out_dir = os.path.abspath(out_dir)
    os.makedirs(out_dir, exist_ok=True)
    sc = bpy.context.scene
    meta = {
        "slug": slug,
        "canvas": canvas_size(),
        "canvas_h": STATE["canvas_h"],
        "render_px": sc.render.resolution_x,
        "mainframe": _mainframe_box(),
        "anchors": STATE["anchors"],
    }
    with open(os.path.join(out_dir, f"{slug}.json"), "w") as f:
        json.dump(meta, f, indent=2)
    if ARGS.get("blend"):
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out_dir, f"{slug}.blend"))
    sc.render.filepath = os.path.join(out_dir, f"{slug}.png")
    if ARGS.get("norender") != "1":
        bpy.ops.render.render(write_still=True)
        meta_mask = os.path.join(out_dir, f"{slug}_mask.png")
        if STATE["mask"]:
            _render_mask(meta_mask)
        elif os.path.exists(meta_mask):
            os.remove(meta_mask)
    print(f"[vt] wrote {slug}: {json.dumps(meta['mainframe'])}")
