"""Preview of the exported kit: re-imports public/city3d/kit.raw.glb (same geometry as
kit.glb) and lays out a small district using ONLY the city3d.ts placement rules, so it
also proves orientation + origins. -> docs/art/city3d-kit.png
  blender -b --factory-startup -P art/blender/city3d/preview.py"""
import os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__))
BL = os.path.dirname(HERE)
sys.path.insert(0, BL)
import bpy
from mathutils import Vector
import vt_scene as vt
import looks
from vt_scene import hex_rgb

ROOT = os.path.abspath(os.path.join(BL, "..", ".."))
vt.begin(floor=False, lines=False)
sc = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "public", "city3d", "kit.raw.glb"))
SRC = {o.name: o for o in sc.objects if "__" in o.name}
for o in SRC.values():
    o.hide_render = True
    o.hide_viewport = True


def place(name, gx, gz, y=0.0, rot=0.0, tint=None):
    """glTF placement (x, y, z) -> Blender (x, -z, y)."""
    src = SRC[name]
    o = src.copy()
    o.data = src.data.copy() if tint else src.data
    o.hide_render = False
    sc.collection.objects.link(o)
    o.location = (gx, -gz, y)
    o.rotation_euler = (0, 0, math.radians(rot))
    if tint:
        for i, m in enumerate(o.data.materials):
            if m and m.name.split(".")[0] in tint:
                c = m.copy()
                p = c.node_tree.nodes.get("Principled BSDF")
                col = (*hex_rgb(tint[m.name.split(".")[0]]), 1)
                if m.name.startswith("LED_Brand"):
                    p.inputs["Emission Color"].default_value = col
                    p.inputs["Emission Strength"].default_value = 3.0
                else:
                    p.inputs["Base Color"].default_value = col
                o.data.materials[i] = c
    return o


def building(style, floors, roof, gx, gz, color, accent="#F4F2EE"):
    t = {"Brand_Primary": color, "LED_Brand": color, "Brand_Accent": accent}
    place("sidewalk__block", gx + 0.5, gz + 0.5)
    place(f"{style}__ground", gx + 0.5, gz + 0.5, 0, tint=t)
    for k in range(1, floors):
        place(f"{style}__floor", gx + 0.5, gz + 0.5, 0.22 + 0.16 * (k - 1), tint=t)
    place(f"roof__{roof}", gx + 0.5, gz + 0.5, 0.22 + 0.16 * (floors - 1), tint=t)


# a 7 x 7 district: roads on even rows/cols, buildings on odd cells, plaza in the middle
N = 7
specs = [("glass-tower", 6, "flat", "#38A3F1"), ("office", 4, "antenna", "#2563EB"), ("brick-loft", 3, "terrace", "#72C6BD"),
         ("storefront", 2, "garden", "#22C55E"), ("studio", 3, "billboard", "#E5322D"), ("landmark", 2, "dome", "#8C6A43"),
         ("glass-tower", 4, "antenna", "#7C5CFF"), ("office", 3, "flat", "#F97316")]
k = 0
for gx in range(-1, N):
    for gz in range(-1, N):
        edge = gx in (-1, N - 1) or gz in (-1, N - 1)
        if edge:
            if gx == -1 and 0 <= gz < N - 1:
                place("quay__edge", gx + 0.5, gz + 0.5, rot=180)
            else:
                place("water__open", gx + 0.5, gz + 0.5)
            continue
        if gx in (3, 4) and gz in (3, 4):
            continue  # the 2x2 plaza goes here
        if gx % 2 == 0 and gz % 2 == 0:
            place("road__cross", gx + 0.5, gz + 0.5)
        elif gx % 2 == 0:
            place("road__straight", gx + 0.5, gz + 0.5, rot=90)
        elif gz % 2 == 0:
            place("road__straight" if (gx + gz) % 4 else "road__crosswalk", gx + 0.5, gz + 0.5)
        elif (gx, gz) == (1, 5):
            place("park__tile", gx + 0.5, gz + 0.5)
        elif (gx, gz) == (5, 5):
            place("lot__for_lease", gx + 0.5, gz + 0.5)
        else:
            s = specs[k % len(specs)]
            building(s[0], s[1], s[2], gx, gz, s[3])
            k += 1
place("plaza__center", 4.0, 4.0)
# props
for i, (x, z, y) in enumerate(((1.5, 2.0, 1.25), (4.0, 1.5, 1.6), (2.0, 4.0, 1.4), (5.2, 3.0, 1.1))):
    place(f"prop__flyer_{i + 1}", x, z, y, rot=0 if i % 2 else 90)
place("prop__drone", 3.0, 2.0, 1.0)
for x in (1.0, 3.2, 5.1):
    place("prop__car", x, 2.42, 0.0)
place("prop__hoverboat", -0.5, 2.3, 0.0, rot=90)
place("prop__boat", -0.5, 4.6, 0.0, rot=90)
for i in range(7):
    place("maglev__track", i + 0.5, -0.0)
place("prop__maglev_head", 4.6, 0.0, 0.58)
place("prop__maglev_car", 3.6, 0.0, 0.58)
for (x, z) in ((0.85, 0.85), (2.85, 2.85), (4.85, 0.85), (2.15, 4.85)):
    place("prop__tree", x, z)
    place("prop__lamp", x + 0.3, z - 0.3)

# lighting / camera: octane look, the city3d.ts camera (elevation 30, yaw 45, from +X+Z)
looks.set_look("octane")
looks.render_settings(sc, 128)
sc.render.film_transparent = False
w = sc.world.node_tree.nodes.get("Background")
cam = sc.camera
cam.data.ortho_scale = 10.5
cam.rotation_euler = (math.radians(60), 0, math.radians(45))
target = Vector((3.0, -3.0, 0.4))
fwd = cam.rotation_euler.to_matrix() @ Vector((0, 0, -1))
cam.location = target - fwd * 40
cam.data.clip_end = 200
sc.render.resolution_x, sc.render.resolution_y = 2400, 1500
cam.data.sensor_fit = "HORIZONTAL"
out = os.path.join(ROOT, "docs", "art", "city3d-kit.png")
sc.render.image_settings.color_mode = "RGB"
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
print("[preview] wrote", out)
