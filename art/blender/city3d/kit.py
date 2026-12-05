"""Vibe Tribe 3D city kit -> public/city3d/kit.raw.glb (then art/city3d-optimize.mjs).
  blender -b --factory-startup -P art/blender/city3d/kit.py [-- --preview 1]

Follows src/lib/city3d.ts exactly:
  1 unit = 1 cell; parts sit at the block footprint (0.76, centred) with the origin at the
  block's ground centre (y = 0); ground floor 0.22, floor 0.16, roofs sized to the block.
  Node names <style>__ground, <style>__floor, roof__<roof>; city pieces / props as listed
  in public/city3d/manifest.json. Material names: Brand_Primary, Brand_Accent, LED_Brand,
  Windows_Lit, Glass, Sign_Face, Logo_Face, Billboard_Face (+ neutral M_* / E_* materials).
Blender Z-up is exported Y-up: Blender +X -> glTF +X, Blender -Y -> glTF +Z. So the
"front-left" facade (seen by the +X+Z camera) is the Blender -Y face (glTF +Z face) and the
"front-right" facade is the Blender +X face (glTF +X face).

Geometry is modelled at 4 units per cell (shared with the 2D renders) and scaled by 1/4.
"""
import os, sys, math, json, time
HERE = os.path.dirname(os.path.abspath(__file__))
BL = os.path.dirname(HERE)
sys.path.insert(0, BL)
if "--" not in sys.argv:
    sys.argv += ["--"]
sys.argv += ["--look", "gltf"]
import bpy
from mathutils import Vector, Matrix
import vt_scene as vt
import looks
import vt_city as C
import city_tiles as TL
import city_props as PR
import vt_props as P
from vt_scene import box, cyl, plane, sphere, emit, gltf_mat, hex_rgb

ROOT = os.path.abspath(os.path.join(BL, "..", ".."))
OUT_DIR = os.path.join(ROOT, "public", "city3d")
S = 0.25  # 4-unit modelling scale -> 1 unit per cell

vt.begin(floor=False, lines=False)
looks.set_look("gltf")
# city3d.ts heights (x4 because we model at 4 units per cell); no overlap needed in 3D
C.HG = 0.22 * 4
C.HF = 0.16 * 4
C.OVER = 0.0
TL.M = 0.0

SEM = {
    "Brand_Primary": gltf_mat("Brand_Primary", "#F4F5F7", "prop"),
    "Brand_Accent": gltf_mat("Brand_Accent", "#F4F5F7", "prop"),
    "LED_Brand": gltf_mat("LED_Brand", "#FFFFFF", "prop", emission="#FFFFFF", strength=2.0),
    "Windows_Lit": gltf_mat("Windows_Lit", "#3A4D63", "prop", emission="#FFD9A0", strength=1.0),
    "Glass": gltf_mat("Glass", "#8FB0CE", "metal"),
    "Sign_Face": gltf_mat("Sign_Face", "#FFFFFF", "prop", emission="#FFFFFF", strength=1.0),
    "Logo_Face": gltf_mat("Logo_Face", "#FFFFFF", "prop"),
    "Billboard_Face": gltf_mat("Billboard_Face", "#FFFFFF", "prop", emission="#FFFFFF", strength=1.0),
}
SEM["Glass"].node_tree.nodes.get("Principled BSDF").inputs["Roughness"].default_value = 0.08
SEM["Glass"].node_tree.nodes.get("Principled BSDF").inputs["Metallic"].default_value = 0.35
SEM["Windows_Lit"].node_tree.nodes.get("Principled BSDF").inputs["Roughness"].default_value = 0.12

KIT = bpy.data.collections.new("KIT")
bpy.context.scene.collection.children.link(KIT)
REPORT = {}


def mat_name(o):
    m = o.data.materials[0] if o.type == "MESH" and o.data.materials else None
    return m.name if m else ""


CUR = {"name": ""}
# facade cladding that carries the brand colour (profile.building.facade -> Brand_Primary)
PRIMARY = {"glass-tower": ("slab", "canopy"), "office": ("core",), "storefront": ("canopy",),
           "studio": ("core",), "brick-loft": (), "landmark": ()}
PRIMARY_FLOOR_ONLY = {"storefront": ("core",)}


def semantic(o, r):
    """Pick the contract material for one object (None = keep its own)."""
    style, _, part = CUR["name"].partition("__")
    names = PRIMARY.get(style, ()) + (PRIMARY_FLOOR_ONLY.get(style, ()) if part == "floor" else ())
    if any(o.name.split(".")[0] == n for n in names):
        return "Brand_Primary"
    if o is r.get("sign"):
        return "Sign_Face"
    if o is r.get("logo"):
        return "Logo_Face"
    if o is r.get("billboard"):
        return "Billboard_Face"
    mn = mat_name(o)
    if o.get("vt_mask"):
        if mn.startswith("E_"):
            return "LED_Brand"
        if any(k in o.name for k in ("umb", "planter", "bb_frame", "finial")):
            return "Brand_Accent"
        return "Brand_Primary"
    if o.get("vt_light") and ("city_glass" in mn or "city_interior" in mn or mn.startswith("city_glass")):
        return "Windows_Lit"
    if mn.startswith("city_glass") or mn.startswith("rail_glass") or mn.startswith("shelter_glass") or mn.startswith("dome_glass"):
        return "Glass"
    return None


def build(name, fn, kind):
    """Run a builder, then turn everything it made into ONE mesh node `name` at the origin."""
    CUR["name"] = name
    before = set(bpy.data.objects)
    r = fn() or {}
    if not isinstance(r, dict):
        r = {}
    new = [o for o in bpy.data.objects if o not in before]
    keep = []
    for o in new:
        if o.type == "MESH":
            if o.hide_render and o is not r.get("logo"):
                continue
            o.hide_render = False
            sem = semantic(o, r)
            if sem:
                o.data.materials.clear()
                o.data.materials.append(SEM[sem])
            keep.append(o)
    # apply modifiers + parent transforms, then join
    dg = bpy.context.evaluated_depsgraph_get()
    meshes = []
    for o in keep:
        ev = o.evaluated_get(dg)
        me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
        me.transform(o.matrix_world)
        nob = bpy.data.objects.new(o.name + "_m", me)
        KIT.objects.link(nob)
        meshes.append(nob)
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    ob.data.transform(Matrix.Scale(S, 4))
    # drop the UV layer from parts that don't need it except the face quads (kept on all; small)
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    mats = sorted({m.name for m in ob.data.materials if m})
    REPORT[name] = {"kind": kind, "tris": tris, "materials": mats}
    print(f"[kit] {name:26s} {tris:5d} tris  {', '.join(m for m in mats if m in SEM)}", flush=True)
    return ob


def main():
    """Build every part, bake AO, export (kit.py run directly). Importing kit gives build()."""
    global REPORT
    # ------------------------------------------------------------------ buildings --
    for style, (ground, floor) in C.STYLES.items():
        build(f"{style}__ground", ground, "ground")
        build(f"{style}__floor", floor, "floor")
    for roof, fn in C.ROOFS.items():
        build(f"roof__{roof}", fn, "roof")


    # --------------------------------------------------------------- city pieces --
    def plaza():
        """2x2 Tribe Center plaza (8 model units) with the arch-logo landmark at its centre."""
        pv = gltf_mat("M_plaza_pavers", "#E7E9EC", "stone")
        box("plaza", (8, 8, 0.04), (0, 0, 0), pv)
        rim = gltf_mat("M_plaza_rim", "#C9CED5", "stone")
        for (sx, sy, lx, ly) in ((8, 0.1, 0, -3.95), (8, 0.1, 0, 3.95), (0.1, 8, -3.95, 0), (0.1, 8, 3.95, 0)):
            box("rim", (sx, sy, 0.06), (lx, ly, 0), rim)
        # glass tile with teal light edge
        g = gltf_mat("M_tile_glass", "#1A2433", "metal")
        T = 2.8
        box("tile", (T, T, 0.28), (0, 0, 0.04), g)
        teal = gltf_mat("E_teal_edge", "#72C6BD", "prop", emission="#72C6BD", strength=3.0)
        for (sx, sy, lx, ly) in ((T, 0.05, 0, -T / 2), (T, 0.05, 0, T / 2), (0.05, T, -T / 2, 0), (0.05, T, T / 2, 0)):
            box("edge", (sx, sy, 0.04), (lx, ly, 0.3), teal)
        gold = gltf_mat("M_gold", "#F2C06B", "metal")
        arch = vt.poly_prism("arch", vt.arch_pts(2.0, 3.1, 0.47, 24), 0.42, (0, 0, 0.32), gold, axis="y")
        arch.rotation_euler = (0, 0, math.radians(45))
        inner = vt.poly_prism("arch_glow", vt.arch_pts(1.06, 2.62, 0.035, 24), 0.44, (0, 0, 0.32), gltf_mat("E_arch", "#FFE7C2", "prop", emission="#FFE7C2", strength=3.0), axis="y")
        inner.rotation_euler = (0, 0, math.radians(45))
        sphere("signal", 0.13, (0, 0, 3.95), teal, seg=12, rings=8)
        # trees, benches, lamps around
        for (x, y) in ((-3, 3), (3, 3), (-3, -3), (3, -3)):
            PR_tree(x, y)
        for (x, y, f) in ((-2.0, -1.0, "y"), (1.0, -2.2, "x")):
            P.bench("bench", (x, y), w=1.1, facing=f, wood="#C9A27A")
        return {}


    def PR_tree(x, y):
        before = set(bpy.data.objects)
        PR.tree(True)
        for o in set(bpy.data.objects) - before:
            if o.parent is None:
                o.location.x += x
                o.location.y += y


    def maglev_track():
        """One cell of elevated maglev track along X (model units: 4 long), pillar at the centre."""
        w = gltf_mat("M_composite", "#F1F2F4", "prop")
        box("beam", (4.0, 0.5, 0.16), (0, 0, 2.2), w)
        box("rail_led", (4.0, 0.52, 0.03), (0, 0, 2.3), gltf_mat("E_track_led", "#8FE3DA", "prop", emission="#8FE3DA", strength=2.0))
        cyl("pillar", 0.16, 2.2, (0, 0, 0), w, seg=16, r2=0.12)
        return {}


    PIECES = {
        "road__straight": lambda: TL.road("x"),
        "road__crosswalk": lambda: (TL.road("x"), TL.zebra("x", 0.0)),
        "road__cross": TL.tile_road_cross,
        "sidewalk__block": TL.tile_sidewalk_block,
        "park__tile": TL.tile_park,
        "water__open": TL.tile_water,
        "quay__edge": lambda: TL.tile_water_edge("nw"),
        "lot__for_lease": TL.tile_lot,
        "plaza__center": plaza,
        "maglev__track": maglev_track,
    }
    for name, fn in PIECES.items():
        build(name, fn, "piece")

    PROPS = {
        "prop__flyer_1": lambda: PR.flyer("#F1F2F4", "f", "s"),
        "prop__flyer_2": lambda: PR.flyer("#3A3F48", "f", "s"),
        "prop__flyer_3": lambda: PR.flyer("#B9C0C8", "f", "l"),
        "prop__flyer_4": lambda: PR.flyer("#2E4466", "f", "l"),
        "prop__drone": PR.drone,
        "prop__maglev_head": lambda: PR.maglev("head"),
        "prop__maglev_car": lambda: PR.maglev("car"),
        "prop__hoverboat": PR.hoverboat,
        "prop__tree": lambda: PR.tree(False),
        "prop__tree_big": lambda: PR.tree(True),
        "prop__lamp": lambda: PR.lamp(True),
        "prop__bench": PR.bench,
        "prop__car": lambda: PR.car("#F1F2F4", "f"),
        "prop__boat": lambda: PR.boat("yacht"),
    }
    for name, fn in PROPS.items():
        build(name, fn, "prop")

    # ---------------------------------------------------------------------- export --
    os.makedirs(OUT_DIR, exist_ok=True)
    for o in list(bpy.context.scene.objects):
        if o.type in ("LIGHT", "EMPTY"):
            bpy.data.objects.remove(o, do_unlink=True)
    if vt.ARGS.get("ao", "1") == "1":
        sys.path.insert(0, HERE)
        import bake_ao
        t0 = time.time()
        img = bake_ao.bake(list(KIT.objects), size=int(vt.ARGS.get("ao_size", "1024")))
        print(f"[kit] baked AO atlas {img.size[0]}px in {time.time() - t0:.1f}s", flush=True)
    # single-sided in glTF (closed meshes; face quads point at the camera) -> cheaper in three.js
    for o in KIT.objects:
        for m in o.data.materials:
            if m:
                m.use_backface_culling = True
    bpy.ops.object.select_all(action="DESELECT")
    for o in KIT.objects:
        o.select_set(True)
    raw = os.path.join(OUT_DIR, "kit.raw.glb")
    bpy.ops.export_scene.gltf(filepath=raw, export_format="GLB", use_selection=True, export_apply=True,
                              export_yup=True, export_lights=False, export_cameras=False,
                              export_materials="EXPORT", export_texcoords=True, export_normals=True,
                              export_image_format="WEBP", export_image_quality=72)
    with open(os.path.join(HERE, "kit-report.json"), "w") as f:
        json.dump(REPORT, f, indent=2)
    print(f"[kit] exported {len(KIT.objects)} nodes -> {raw}")

    # --------------------------------------------------------------------- preview --
    if vt.ARGS.get("preview") == "1":
        import runpy
        runpy.run_path(os.path.join(HERE, "preview.py"), init_globals={"KIT": KIT, "REPORT": REPORT, "ROOT": ROOT}, run_name="__main__")


if __name__ == "__main__":
    main()
