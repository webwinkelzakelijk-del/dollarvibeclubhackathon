"""Bake ambient occlusion for every KIT mesh into ONE shared atlas (lightmap UVs in a
second UV layer "AO" -> glTF TEXCOORD_1) and wire it as each material's glTF occlusion
texture (three.js GLTFLoader -> material.aoMap). Called from kit.py before export."""
import math
import bpy
from mathutils import Vector


def ensure_uv_layers(objs):
    for o in objs:
        me = o.data
        if "UVMap" not in me.uv_layers:
            me.uv_layers.new(name="UVMap")
        if "AO" not in me.uv_layers:
            me.uv_layers.new(name="AO")
        me.uv_layers["AO"].active = True
        me.uv_layers["UVMap"].active_render = True


def lightmap_pack(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.lightmap_pack(PREF_CONTEXT="ALL_FACES", PREF_PACK_IN_ONE=True, PREF_NEW_UVLAYER=False, PREF_BOX_DIV=48, PREF_MARGIN_DIV=0.15)
    bpy.ops.object.mode_set(mode="OBJECT")


def gltf_output_group():
    name = "glTF Material Output"
    if name in bpy.data.node_groups:
        return bpy.data.node_groups[name]
    g = bpy.data.node_groups.new(name, "ShaderNodeTree")
    g.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    g.nodes.new("NodeGroupInput")
    return g


def bake(objs, size=1024, samples=48):
    sc = bpy.context.scene
    ensure_uv_layers(objs)
    lightmap_pack(objs)
    img = bpy.data.images.new("kit_ao", size, size, alpha=False)
    img.generated_color = (1, 1, 1, 1)
    # spread the parts out so they don't occlude each other while baking
    home = {o: o.location.copy() for o in objs}
    n = math.ceil(math.sqrt(len(objs)))
    for i, o in enumerate(objs):
        o.location = Vector(((i % n) * 4.0, (i // n) * 4.0, 0))
    # ground plane so buildings get contact shadow at their base
    bpy.ops.mesh.primitive_plane_add(size=400, location=(n * 2, n * 2, -0.0005))
    floor = bpy.context.active_object
    mats = {m for o in objs for m in o.data.materials if m}
    nodes = {}
    for m in mats:
        nt = m.node_tree
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        uv = nt.nodes.new("ShaderNodeUVMap")
        uv.uv_map = "AO"
        nt.links.new(uv.outputs[0], tex.inputs["Vector"])
        nt.nodes.active = tex
        nodes[m] = tex
    sc.render.engine = "CYCLES"
    sc.cycles.samples = samples
    sc.cycles.device = "GPU"
    sc.render.bake.margin = 4
    sc.world.light_settings.distance = 0.35 if hasattr(sc.world.light_settings, "distance") else None
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.bake(type="AO", use_clear=True, margin=4)
    # put everything back, wire the occlusion output for the glTF exporter
    for o, loc in home.items():
        o.location = loc
    bpy.data.objects.remove(floor, do_unlink=True)
    grp = gltf_output_group()
    for m, tex in nodes.items():
        nt = m.node_tree
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(tex.outputs["Color"], sep.inputs[0])
        out = nt.nodes.new("ShaderNodeGroup")
        out.node_tree = grp
        nt.links.new(sep.outputs[0], out.inputs["Occlusion"])
    img.pack()
    return img
