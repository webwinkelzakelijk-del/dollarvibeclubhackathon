"""Business-district plinths (concepts 16/17) for the map renderer (Lane C).
Same camera/look as the rooms; canvas shifted so the floor diamond's TOP vertex sits
at canvas (256, 0). The diamond stays transparent (the room art draws the floor).
  plinth-night : dark smoked-glass body, 56 px  (glowing top edge added in art/world-assets.mjs)
  plinth-day   : slate-grey matte body, 56 px   (warm-white edge added in art/world-assets.mjs)
  segment-*    : one 28 px tower segment of the same material
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import vt_scene as vt
import looks
import world_slabs_lib as W
from vt_scene import hex_rgb


def glass_night():
    m = bpy.data.materials.new("plinth_night")
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*hex_rgb("#161D29"), 1)
    p.inputs["Roughness"].default_value = 0.14
    p.inputs["Coat Weight"].default_value = 1.0
    p.inputs["Coat Roughness"].default_value = 0.03
    p.inputs["Specular IOR Level"].default_value = 0.6
    # faint inner glow rising from the base (smoked glass lit from inside)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs[0])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (*hex_rgb("#2A3550"), 1)
    ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[1].color = (0, 0, 0, 1)
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = -2 * W.H_SEG
    mr.inputs["From Max"].default_value = 0.0
    nt.links.new(sep.outputs[2], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], p.inputs["Emission Color"])
    p.inputs["Emission Strength"].default_value = 0.6
    return m


def slate_day():
    m = bpy.data.materials.new("plinth_day")
    m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*hex_rgb("#7D8692"), 1)
    p.inputs["Roughness"].default_value = 0.62
    return m


for variant, mat_fn in (("night", glass_night), ("day", slate_day)):
    for slug, layers in ((f"plinth-{variant}", 2), (f"segment-{variant}", 1)):
        vt.begin(floor=False, center_y=128, lines=False)
        mat = mat_fn()
        hold = W.holdout()
        W.slab(slug, -layers * W.H_SEG, -0.004, mat, hold)
        vt.finish(f"world-{slug}")
