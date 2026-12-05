"""Contact sheets of the city library: docs/art/library-<category>.png (Blender, octane look,
the city3d.ts camera). Each asset is laid out on a grid with a thin ground tile and its name.
  blender -b --factory-startup -P art/library/contact.py [-- --only vehicles]"""
import os, sys, math, json
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "art", "blender"))
import bpy
from mathutils import Vector
import vt_scene as vt
import looks

args = vt.parse_args()
only = [s for s in args.get("only", "").split(",") if s]
report = json.load(open(os.path.join(HERE, "library-report.json")))
cats = sorted({r["category"] for r in report.values()})
for cat in cats:
    if only and cat not in only:
        continue
    raw = os.path.join(ROOT, "public", "city3d", f"library-{cat}.raw.glb")
    if not os.path.exists(raw):
        continue
    vt.begin(floor=False, lines=False)
    sc = bpy.context.scene
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=raw)
    objs = sorted([o for o in bpy.data.objects if o not in before and o.type == "MESH"], key=lambda o: o.name)
    n = len(objs)
    cols = math.ceil(math.sqrt(n * 1.6))
    sizes = sorted(max(o.dimensions.x, o.dimensions.y, o.dimensions.z * 0.8) for o in objs)
    cell = sizes[int(len(sizes) * 0.7)] * 1.5 + 0.05  # oversize assets may spill into the next cell
    objs.sort(key=lambda o: -max(o.dimensions.x, o.dimensions.y))
    tile = vt.gltf_mat("contact_tile", "#DADDE2", "stone") if hasattr(vt, "gltf_mat") else None
    for i, o in enumerate(objs):
        gx, gy = i % cols, i // cols
        x, y = gx * cell, -gy * cell
        o.location = (x, y, o.location.z if "flyer" not in o.name else max(0.08, o.dimensions.z / 2 + 0.05))
        bpy.ops.mesh.primitive_plane_add(size=cell * 0.92, location=(x, y, -0.002))
        p = bpy.context.active_object
        m = bpy.data.materials.new("tile")
        m.use_nodes = True
        m.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (*vt.hex_rgb("#E3E6EA"), 1)
        p.data.materials.append(m)
    looks.set_look("octane")
    looks.render_settings(sc, 64)
    sc.render.film_transparent = False
    w = sc.world.node_tree.nodes.get("Background")
    cam = sc.camera
    cam.rotation_euler = (math.radians(60), 0, math.radians(45))
    rows = math.ceil(n / cols)
    centre = Vector(((cols - 1) * cell / 2, -(rows - 1) * cell / 2, 0.15))
    fwd = cam.rotation_euler.to_matrix() @ Vector((0, 0, -1))
    cam.location = centre - fwd * 40
    cam.data.ortho_scale = (cols + rows) * cell * 0.75
    cam.data.clip_end = 200
    sc.render.resolution_x, sc.render.resolution_y = 1800, 1200
    out = os.path.join(ROOT, "docs", "art", f"library-{cat}.png")
    sc.render.image_settings.color_mode = "RGB"
    sc.render.filepath = out
    bpy.ops.render.render(write_still=True)
    print(f"[contact] {cat}: {n} assets -> {out}", flush=True)
