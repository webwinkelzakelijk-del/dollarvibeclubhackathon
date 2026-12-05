"""World pieces for the map renderer (Lane C): the slab body under a room tile and
a stackable tower segment. Same camera/sun as the rooms, but the canvas is shifted
so the floor diamond's TOP vertex sits at canvas (256, 0):
  diamond top (256,0) right (512,128) bottom (256,256) left (0,128).
The diamond itself stays transparent (the room art draws the floor); only the two
visible side faces are rendered.
  slab-base    : stone band over an earth/rock layer, 56 px tall (2 x SLAB_HEIGHT)
  slab-segment : stone band only, 28 px tall (SLAB_HEIGHT)
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import bmesh
import vt_scene as vt
from vt_scene import hex_rgb

PX_PER_Z = 0.866025 * vt.CANVAS / (vt.TILE * vt.SQRT2)  # canvas px per world unit of height
H_SEG = 28 / PX_PER_Z


def side_coords(nt):
    """Vector (x + y, z) so one 2D texture wraps both visible side faces."""
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs[0])
    add = nt.nodes.new("ShaderNodeMath")
    add.operation = "SUBTRACT"
    nt.links.new(sep.outputs[0], add.inputs[0])
    nt.links.new(sep.outputs[1], add.inputs[1])
    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(add.outputs[0], comb.inputs[0])
    nt.links.new(sep.outputs[2], comb.inputs[1])
    return comb.outputs[0]


def stone_mat():
    mat = bpy.data.materials.new("slab_stone")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    vec = side_coords(nt)
    tex = nt.nodes.new("ShaderNodeTexBrick")
    tex.offset = 0.5
    tex.inputs["Scale"].default_value = 1.0
    tex.inputs["Brick Width"].default_value = 0.62
    tex.inputs["Row Height"].default_value = H_SEG / 2.0
    tex.inputs["Mortar Size"].default_value = 0.022
    tex.inputs["Mortar Smooth"].default_value = 0.4
    tex.inputs["Bias"].default_value = 0.0
    tex.inputs["Color1"].default_value = (*hex_rgb("#8C9DB0"), 1)
    tex.inputs["Color2"].default_value = (*hex_rgb("#7689A0"), 1)
    tex.inputs["Mortar"].default_value = (*hex_rgb("#46525F"), 1)
    nt.links.new(vec, tex.inputs["Vector"])
    vt._soft_shader(nt, tex.outputs["Color"], shade=0.62, mottle=0.18)
    return mat


def earth_mat():
    mat = bpy.data.materials.new("slab_earth")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    vec = side_coords(nt)
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 7.0
    nt.links.new(vec, vor.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    e = ramp.color_ramp.elements
    e[0].position = 0.0
    e[0].color = (*hex_rgb("#9A8670"), 1)  # pebble
    e[1].position = 0.30
    e[1].color = (*hex_rgb("#7B5536"), 1)  # earth
    nt.links.new(vor.outputs["Distance"], ramp.inputs["Fac"])
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 3.0
    nt.links.new(vec, noise.inputs["Vector"])
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    nt.links.new(noise.outputs["Fac"], mix.inputs[0])
    nt.links.new(ramp.outputs["Color"], mix.inputs[6])
    mix.inputs[7].default_value = (*hex_rgb("#C9B8A6"), 1)
    vt._soft_shader(nt, mix.outputs[2], shade=0.6, mottle=0.15)
    return mat


def holdout():
    mat = bpy.data.materials.new("holdout")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    o = nt.nodes.new("ShaderNodeOutputMaterial")
    h = nt.nodes.new("ShaderNodeHoldout")
    nt.links.new(h.outputs[0], o.inputs["Surface"])
    return mat


def slab(name, z0, z1, mat, top_holdout):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= vt.TILE
        v.co.y *= vt.TILE
        v.co.z = z1 if v.co.z > 0 else z0
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    me.materials.append(top_holdout)
    for p in me.polygons:
        p.material_index = 1 if p.normal.z > 0.5 else 0
    ob = bpy.data.objects.new(name, me)
    vt.STATE["noline"].objects.link(ob)
    return ob


for slug, layers in (
    ("slab-base", [("stone", -H_SEG, 0.0), ("earth", -2 * H_SEG, -H_SEG)]),
    ("slab-segment", [("stone", -H_SEG, 0.0)]),
):
    vt.begin(floor=False, center_y=128, lines=False)
    ho = holdout()
    mats = {"stone": stone_mat(), "earth": earth_mat()}
    for i, (kind, z0, z1) in enumerate(layers):
        slab(f"{slug}_{i}", z0, z1, mats[kind], ho)
    vt.finish(f"world-{slug}")
