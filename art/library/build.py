"""Vibe Tribe 3D city LIBRARY builder (Blender headless).
  blender -b --factory-startup -P art/library/build.py [-- --only vehicles,nature]

Takes third-party CC0 models fetched by art/library/fetch.mjs into art/vendor/ (see
art/library/sources.json) and turns them into ONE coherent futuristic city:
  * every face is RE-MATERIALED into a small shared palette (white composite, concrete,
    steel, dark, glass, wood, foliage, brand-tintable Brand_Primary/Brand_Accent, Windows_Lit,
    warm light) by sampling its colour from the source texture/material -> no textures,
    very few materials (Lane K merges the city per material => few draw calls);
  * normalised to src/lib/city3d.ts: 1 unit = 1 cell, Y up, origin = foot on the ground
    (centred), vehicles/boats/flyers face +X, buildings fit the 0.76 block;
  * triangle caps (props <= 800, buildings <= 3000) via Decimate;
  * exported per category as public/city3d/library-<category>.raw.glb
    (then node art/library/pack.mjs optimises + writes the manifest).
"""
import os, sys, math, json, colorsys, time
import bpy
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
VENDOR = os.path.join(ROOT, "art", "vendor", "kenney")
OUT = os.path.join(ROOT, "public", "city3d")
ARGS = {}
if "--" in sys.argv:
    rest = sys.argv[sys.argv.index("--") + 1:]
    for i in range(0, len(rest) - 1, 2):
        ARGS[rest[i].lstrip("-")] = rest[i + 1]
ONLY = [s for s in ARGS.get("only", "").split(",") if s]

# ------------------------------------------------------------------ palette ---
def hex_rgb(h):
    h = h.lstrip("#")
    s = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in s)


PALETTE_DEF = {
    # name: (base colour, roughness, metallic, emission, strength)
    "L_White": ("#EEF0F2", 0.45, 0.0, None, 0),
    "L_Concrete": ("#C3C9D1", 0.8, 0.0, None, 0),
    "L_Steel": ("#8E97A3", 0.35, 0.7, None, 0),
    "L_Dark": ("#2A2E36", 0.5, 0.2, None, 0),
    "L_Wood": ("#B58A5E", 0.7, 0.0, None, 0),
    "L_Leaf": ("#6FA35A", 0.75, 0.0, None, 0),
    "L_LeafDark": ("#4C8443", 0.75, 0.0, None, 0),
    "L_Trunk": ("#6E4A33", 0.8, 0.0, None, 0),
    "L_Skin": ("#D9B79A", 0.6, 0.0, None, 0),
    "L_Flower": ("#E98AA8", 0.6, 0.0, None, 0),
    "L_Light": ("#FFF1D8", 0.4, 0.0, "#FFE3B8", 3.0),
    "L_Water": ("#2C5E73", 0.1, 0.1, None, 0),
    "Glass": ("#8FB0CE", 0.08, 0.35, None, 0),
    "Windows_Lit": ("#3A4D63", 0.12, 0.0, "#FFD9A0", 1.0),
    "Brand_Primary": ("#F4F5F7", 0.45, 0.0, None, 0),
    "Brand_Accent": ("#F4F5F7", 0.45, 0.0, None, 0),
    "LED_Brand": ("#FFFFFF", 0.45, 0.0, "#FFFFFF", 2.0),
    # neutral vehicle paints (no taxi yellow); a vehicle picks one by index
    "P_White": ("#F1F2F4", 0.3, 0.2, None, 0),
    "P_Silver": ("#B9C0C8", 0.3, 0.6, None, 0),
    "P_Graphite": ("#3A3F48", 0.3, 0.4, None, 0),
    "P_Navy": ("#2E4466", 0.3, 0.3, None, 0),
    "P_Sand": ("#D8CBB4", 0.35, 0.2, None, 0),
    "P_Sage": ("#8FA89A", 0.35, 0.2, None, 0),
    # muted clothing for people
    "C_Navy": ("#3B4352", 0.8, 0.0, None, 0),
    "C_Stone": ("#C9C2B5", 0.8, 0.0, None, 0),
    "C_Teal": ("#5F8F8A", 0.8, 0.0, None, 0),
}
PAINTS = ["P_White", "P_Silver", "P_Graphite", "P_Navy", "P_Sand", "P_Sage"]
MATS = {}


def mat(name):
    if name in MATS:
        return MATS[name]
    base, rough, metal, em, strength = PALETTE_DEF[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*hex_rgb(base), 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if em:
        p.inputs["Emission Color"].default_value = (*hex_rgb(em), 1)
        p.inputs["Emission Strength"].default_value = strength
    m.use_backface_culling = True
    MATS[name] = m
    return m


NAME_HINTS = [  # (substring of the source material name, palette name or role-dependent key)
    (("leaf", "grass", "bush", "plant", "foliage"), "LEAF"), (("bark", "wood", "trunk", "log", "plank"), "WOOD"),
    (("glass", "window"), "GLASS"), (("dark", "black", "tire", "tyre", "rubber"), "L_Dark"),
    (("light", "lamp", "emiss"), "LIGHT"), (("skin",), "L_Skin"), (("water",), "L_Water"),
]


def classify(rgb, role, paint, mname=""):
    """sRGB 0..1 colour (+ source material name) -> palette material name for this asset role."""
    h, s, v = colorsys.rgb_to_hsv(*rgb)
    low = mname.lower()
    for keys, kind in NAME_HINTS:
        if any(k in low for k in keys):
            if kind == "LEAF":
                return "L_Leaf" if v > 0.55 else "L_LeafDark"
            if kind == "WOOD":
                return "L_Trunk" if (role == "nature" and v < 0.97) else "L_Wood"
            if kind == "GLASS":
                return "Windows_Lit" if role == "building" else "Glass"
            if kind == "LIGHT":
                return "L_Light"
            return kind
    hd = h * 360
    if role == "light" and v > 0.9 and s < 0.6 and (hd < 70 or s < 0.15):
        return "L_Light"
    if v < 0.2:
        return "L_Dark"
    if role == "vehicle" and s >= 0.16 and not (178 <= hd < 250):
        return paint  # any saturated body colour -> the vehicle's neutral paint
    if s < 0.16:
        if role == "people":
            return "C_Stone" if v > 0.6 else "C_Navy"
        return "L_White" if v > 0.72 else ("L_Concrete" if v > 0.48 else "L_Steel")
    if 70 <= hd < 178:
        return "L_Leaf" if v > 0.55 else "L_LeafDark"
    if 178 <= hd < 250:
        if role == "building":
            return "Windows_Lit"
        if role == "people":
            return "C_Teal"
        if role == "water":
            return "L_Water"
        return "Glass"
    if 10 <= hd < 50 and s < 0.75 and (v < 0.85 or s < 0.5):
        if role == "people" and v > 0.55:
            return "L_Skin"
        return "L_Trunk" if v < 0.45 else "L_Wood"
    # saturated accent colours
    if role == "building":
        return "Brand_Primary"
    if role == "vehicle":
        return paint
    if role == "nature":
        return "L_Flower"
    if role == "people":
        return "C_Navy" if v < 0.5 else ("L_Skin" if 12 <= hd < 50 else "C_Teal")
    return "Brand_Accent"


# ------------------------------------------------------------------ import ---
_IMG = {}


def image_array(img):
    if img.name not in _IMG:
        w, h = img.size
        a = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(a)
        _IMG[img.name] = (a.reshape(h, w, 4), w, h)
    return _IMG[img.name]


def to_srgb(c):
    return tuple((c * 12.92) if c <= 0.0031308 else (1.055 * c ** (1 / 2.4) - 0.055) for c in c)


def source_colour_fn(m):
    """Returns f(uv) -> sRGB colour for a source material."""
    if m is None or not m.use_nodes:
        return lambda uv: (0.8, 0.8, 0.8)
    p = next((n for n in m.node_tree.nodes if n.bl_idname == "ShaderNodeBsdfPrincipled"), None)
    if p is None:
        return lambda uv: (0.8, 0.8, 0.8)
    inp = p.inputs["Base Color"]
    if inp.is_linked:
        n = inp.links[0].from_node
        while n and n.bl_idname != "ShaderNodeTexImage" and n.inputs and any(i.is_linked for i in n.inputs):
            n = next(i.links[0].from_node for i in n.inputs if i.is_linked)
        if n and n.bl_idname == "ShaderNodeTexImage" and n.image:
            arr, w, h = image_array(n.image)
            lin = n.image.colorspace_settings.name != "sRGB"

            def f(uv, arr=arr, w=w, h=h, lin=lin):
                x = min(w - 1, max(0, int((uv[0] % 1.0) * w)))
                y = min(h - 1, max(0, int((uv[1] % 1.0) * h)))
                c = arr[y, x, :3]
                return to_srgb(tuple(c)) if not lin else tuple(c)
            return f
    c = tuple(inp.default_value[:3])
    srgb = to_srgb(c)
    return lambda uv: srgb


def import_model(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    return new


def bake_to_single(objs, name):
    """Apply transforms of imported objects, keep meshes only, join -> one object."""
    dg = bpy.context.evaluated_depsgraph_get()
    meshes = []
    for o in objs:
        if o.type != "MESH" or o.name.lower().startswith("icosphere"):
            continue  # Kenney Mini Characters ship a helper icosphere
        ev = o.evaluated_get(dg)
        me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
        me.transform(o.matrix_world)
        nob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(nob)
        meshes.append(nob)
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)
    if not meshes:
        return None
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


def rematerial(ob, role, paint):
    me = ob.data
    uv = me.uv_layers.active.data if me.uv_layers.active else None
    fns = [source_colour_fn(m) for m in me.materials] or [lambda uv: (0.8, 0.8, 0.8)]
    mnames = [m.name if m else "" for m in me.materials] or [""]
    names = []
    idx_of = {}
    assign = np.zeros(len(me.polygons), dtype=np.int32)
    for p in me.polygons:
        if uv is not None:
            u = sum(uv[i].uv[0] for i in p.loop_indices) / p.loop_total
            v = sum(uv[i].uv[1] for i in p.loop_indices) / p.loop_total
        else:
            u = v = 0.5
        mi = min(p.material_index, len(fns) - 1)
        c = fns[mi]((u, v))
        n = classify(c, role, paint, mnames[mi] if mnames[mi] != "colormap" else "")
        if n not in idx_of:
            idx_of[n] = len(names)
            names.append(n)
        assign[p.index] = idx_of[n]
    me.materials.clear()
    for n in names:
        me.materials.append(mat(n))
    me.polygons.foreach_set("material_index", assign)
    # textures are gone: drop UV layers (smaller files)
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    return names


def tris(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def decimate(ob, cap):
    """Collapse-decimate until the triangle count is under the cap (up to 6 passes)."""
    for _ in range(6):
        t = tris(ob)
        if t <= cap:
            return t
        mod = ob.modifiers.new("dec", "DECIMATE")
        mod.ratio = max(0.02, cap / t * 0.9)
        mod.use_collapse_triangulate = True
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
        ob.modifiers.clear()
        old = ob.data
        ob.data = me
        me.name = ob.name
        bpy.data.meshes.remove(old)
    return tris(ob)


def bbox(ob):
    co = np.empty(len(ob.data.vertices) * 3, dtype=np.float32)
    ob.data.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    return co.min(0), co.max(0)


# ---------------------------------------------------------------- selection ---
# (pack, file, category, name, role, size rule, cap, options)
#   size: ("len", L) longest horizontal side -> L;  ("h", H) height -> H;  ("fit", F) footprint -> F
#   ("ref", key) uniform per-group scale learnt from a reference asset (keeps natural variety)
KCC, KCR, KCS, KCAR, KNAT, KWC, KMC, KSP = ("city-kit-commercial", "city-kit-roads", "city-kit-suburban", "car-kit",
                                             "nature-kit", "watercraft-kit", "mini-characters", "space-kit")
GLB = {KCC: "GLB format", KCR: "GLB format", KCS: "GLB format", KCAR: "GLB format", KWC: "GLB format", KMC: "GLB format",
       KNAT: "GLTF format", KSP: "GLTF format"}
SEL = []
PH = os.path.join(ROOT, "art", "vendor", "polyhaven")


def model_path(pack, file):
    if pack == "polyhaven":
        n = file.replace(".glb", "")
        return os.path.join(PH, n, n + ".gltf")
    return os.path.join(VENDOR, pack, "Models", GLB[pack], file)


def add(pack, files, cat, role, size, cap, prefix, **opt):
    for f in files:
        name = f"{prefix}__{f.replace('-', '_').replace('.glb', '').lower()}"
        SEL.append(dict(pack=pack, file=f if f.endswith(".glb") else f + ".glb", cat=cat, name=name, role=role, size=size, cap=cap, opt=opt))


# vehicles (ground) — Kenney Car Kit, face +X, sedan length 0.24 cell
add(KCAR, ["sedan", "sedan-sports", "hatchback-sports", "suv", "suv-luxury", "van", "delivery", "delivery-flat", "truck", "race-future"],
    "vehicles", "vehicle", ("ref", "car", "sedan", 0.24), 800, "car", turn=90)
# flying pods — Kenney Space Kit speeders/racers, face +X, origin = craft centre
add(KSP, ["craft_speederA", "craft_speederB", "craft_speederC", "craft_speederD", "craft_racer", "craft_cargoA", "craft_cargoB", "craft_miner"],
    "vehicles", "vehicle", ("ref", "craft", "craft_speederA", 0.3), 800, "flyer", turn=90, centre=True)
# maglev / monorail — Space Kit (track straight = 1 cell)
add(KSP, ["monorail_trainFront", "monorail_trainPassenger", "monorail_trainCargo", "monorail_trainEnd"],
    "vehicles", "vehicle", ("ref", "train", "monorail_trainPassenger", 0.5), 800, "maglev", turn=90)
add(KSP, ["monorail_trackStraight", "monorail_trackSupport", "monorail_trackCornerLarge"],
    "vehicles", "street", ("ref", "mono", "monorail_trackStraight", 1.0), 800, "maglev_track", turn=90)
# boats — Kenney Watercraft Kit
add(KWC, ["boat-speed-a", "boat-speed-b", "boat-speed-c", "boat-speed-e", "boat-sail-a", "boat-sail-b", "boat-fishing-small", "boat-row-small", "ship-small", "ship-ocean-liner-small", "boat-tug-a", "buoy", "buoy-flag"],
    "water", "water", ("ref", "boat", "boat-speed-a", 0.42), 800, "boat", turn=90)
# trees + plants — Kenney Nature Kit (tree_default height 0.42 cell)
add(KNAT, ["tree_default", "tree_oak", "tree_detailed", "tree_fat", "tree_simple", "tree_small", "tree_tall", "tree_thin", "tree_cone", "tree_blocks",
           "tree_plateau", "tree_pineRoundA", "tree_pineTallA", "tree_pineSmallA", "tree_palmTall", "tree_palm", "tree_default_dark", "tree_oak_dark"],
    "nature", "nature", ("ref", "tree", "tree_default", 0.42), 800, "tree")
add(KNAT, ["plant_bush", "plant_bushLarge", "plant_bushDetailed", "plant_bushSmall", "plant_bushTriangle", "flower_redA", "flower_purpleA", "flower_yellowA",
           "flower_redB", "grass_large", "pot_large", "pot_small", "lily_large", "rock_smallA", "stone_largeA"],
    "nature", "nature", ("ref", "tree", "tree_default", 0.42), 800, "plant")
# street furniture — Kenney City Kit Roads / Suburban
add(KCR, ["light-curved", "light-curved-double", "light-square", "light-square-double", "light-curved-cross", "traffic-light", "traffic-light-hanging",
          "road-sign-empty", "road-sign-empty-hanging", "sign-highway", "sign-highway-wide", "construction-barrier", "construction-cone", "construction-light", "dumpster"],
    "street", "light", ("ref", "road", "light-square", 0.48), 800, "street")
add(KCS, ["planter", "fence-low", "fence", "path-stones-short"], "street", "street", ("ref", "sub", "planter", 0.2), 800, "street")
# futuristic street/plaza tech — Space Kit
add(KSP, ["satelliteDish", "satelliteDish_large", "machine_wireless", "machine_generator", "platform_small", "platform_large", "rocket_baseA",
          "rocket_fuelA", "rocket_topA", "desk_computerScreen", "barrels"],
    "street", "street", ("ref", "space", "platform_small", 0.5), 800, "tech")
# plaza sculptures — Nature Kit statues
add(KNAT, ["statue_obelisk", "statue_ring", "statue_column", "statue_block", "statue_head"], "plaza", "street", ("ref", "statue", "statue_obelisk", 0.55), 800, "sculpture")
# people — Kenney Mini Characters (height 0.1 cell)
add(KMC, ["character-female-a", "character-female-b", "character-female-c", "character-female-d", "character-female-e", "character-female-f",
          "character-male-a", "character-male-b", "character-male-c", "character-male-d", "character-male-e", "character-male-f", "character-robot"],
    "people", "people", ("ref", "people", "character-male-a", 0.1), 800, "person")
# Poly Haven (CC0, real-world metres): street furniture at one scale (street lamp = 0.5 cell tall)
add("polyhaven", ["street_lamp_01", "street_lamp_02", "modular_street_seating", "planter_box_01", "planter_box_02", "planter_box_03",
                  "wooden_picnic_table", "outdoor_table_chair_set_01", "potted_plant_02"],
    "street", "street", ("ref", "ph", "street_lamp_01", 0.5), 800, "ph")
# Poly Haven bronze statues -> plaza sculptures (re-materialed gold/steel), ~0.45 cell long
add("polyhaven", ["bronze_whale_statue", "bronze_ray_statue", "bronze_shark_statue"], "plaza", "street",
    ("ref", "ph_statue", "bronze_whale_statue", 0.45), 800, "sculpture")
# whole buildings — Kenney City Kit Commercial, re-materialed, fit to the 0.76 block
add(KCC, ["building-a", "building-b", "building-c", "building-d", "building-e", "building-f", "building-g", "building-h", "building-i", "building-j",
          "building-k", "building-l", "building-m", "building-n", "building-skyscraper-a", "building-skyscraper-b", "building-skyscraper-c",
          "building-skyscraper-d", "building-skyscraper-e", "detail-awning-wide", "detail-parasol-a", "detail-overhang-wide"],
    "buildings", "building", ("ref", "bld", "building-a", 0.76), 3000, "building")


# ---------------------------------------------------------------------- run ---
def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    report = {}
    scale_ref = {}
    cols = {}
    t0 = time.time()
    # learn uniform per-group scales from the reference assets first
    for s in SEL:
        kind, group, ref, target = s["size"]
        if group in scale_ref:
            continue
        path = model_path(s["pack"], ref + ".glb")
        ob = bake_to_single(import_model(path), "_ref")
        lo, hi = bbox(ob)
        size = hi - lo
        horiz = max(size[0], size[1])
        measure = size[2] if group in ("tree", "people", "road", "statue", "ph") else horiz
        scale_ref[group] = target / measure if measure > 0 else 1.0
        bpy.data.objects.remove(ob, do_unlink=True)
    paint_i = 0
    for s in SEL:
        if ONLY and s["cat"] not in ONLY:
            continue
        path = model_path(s["pack"], s["file"])
        if not os.path.exists(path):
            print("[lib] missing", path)
            continue
        ob = bake_to_single(import_model(path), s["name"])
        if ob is None:
            continue
        paint = PAINTS[paint_i % len(PAINTS)]
        paint_i += 1
        mats = rematerial(ob, s["role"], paint)
        me = ob.data
        if s["opt"].get("turn"):
            me.transform(Matrix.Rotation(math.radians(s["opt"]["turn"]), 4, "Z"))
        k = scale_ref[s["size"][1]]
        me.transform(Matrix.Scale(k, 4))
        lo, hi = bbox(ob)
        if s["cat"] == "buildings" and s["name"].startswith("building__building"):
            # fit the footprint to the 0.76 block (keeps proportions)
            f = 0.76 / max(hi[0] - lo[0], hi[1] - lo[1])
            me.transform(Matrix.Scale(f, 4))
            lo, hi = bbox(ob)
        cx, cy = (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2
        cz = (lo[2] + hi[2]) / 2 if s["opt"].get("centre") else lo[2]
        me.transform(Matrix.Translation((-cx, -cy, -cz)))
        t = decimate(ob, s["cap"])
        lo, hi = bbox(ob)
        cat = s["cat"]
        if cat not in cols:
            cols[cat] = bpy.data.collections.new(f"LIB_{cat}")
            bpy.context.scene.collection.children.link(cols[cat])
        bpy.context.scene.collection.objects.unlink(ob)
        cols[cat].objects.link(ob)
        # glTF axes: Blender X -> X, Blender Z -> Y, Blender -Y -> Z
        report[s["name"]] = {
            "category": cat, "source": (f"polyhaven/{s['file'][:-4]}" if s["pack"] == "polyhaven" else f"kenney/{s['pack']}"), "file": s["file"], "tris": t,
            "size": [round(float(hi[0] - lo[0]), 4), round(float(hi[2] - lo[2]), 4), round(float(hi[1] - lo[1]), 4)],
            "origin": "centre" if s["opt"].get("centre") else "foot",
            "materials": sorted(set(mats)),
        }
        print(f"[lib] {s['name']:42s} {t:5d} tris  {cat}", flush=True)
    # export per category
    os.makedirs(OUT, exist_ok=True)
    for cat, col in cols.items():
        bpy.ops.object.select_all(action="DESELECT")
        for o in col.objects:
            o.select_set(True)
        path = os.path.join(OUT, f"library-{cat}.raw.glb")
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                                  export_lights=False, export_cameras=False, export_materials="EXPORT", export_texcoords=False)
        print(f"[lib] exported {len(col.objects)} -> {path}", flush=True)
    rp = os.path.join(HERE, "library-report.json")
    old = json.load(open(rp)) if (ONLY and os.path.exists(rp)) else {}
    old = {k: v for k, v in old.items() if v["category"] not in cols}
    old.update(report)
    json.dump(old, open(rp, "w"), indent=2)
    print(f"[lib] {len(report)} assets in {time.time() - t0:.1f}s")


main()
