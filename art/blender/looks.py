"""Render looks for every Vibe Tribe asset. Pick with `-- --look octane|flat`.

octane (default, final): an Octane-style render emulated in Cycles: GPU/OptiX path
  tracing, adaptive sampling + OptiX denoiser, AgX "Punchy" grade, a shared soft
  key (warm ~4500K, upper left) + cool fill from the right + thin rim, a soft sky
  for bounce (film stays transparent), physical materials (subtle bevel/bump,
  roughness variation, clearcoat, SSS foliage) and a compositor bloom on RGB with
  the original alpha put back. No DOF and no volumetrics on tiles (pixel-exact).
flat: the fast EEVEE soft-toon preview look.
"""
import math
import bpy
import addon_utils
from mathutils import Vector

LOOK = {"name": "octane"}

KEY_DIR = Vector((1.0, 0.8, -0.9)).normalized()  # light travels this way: shadows fall down-right


def is_octane():
    return LOOK["name"] == "octane"


def is_gltf():
    """glTF export: plain Principled materials (base colour / metal / rough / emission) only."""
    return LOOK["name"] == "gltf"


def set_look(name):
    LOOK["name"] = name if name in ("octane", "flat", "gltf") else "octane"


def _hex(h):
    h = h.lstrip("#")
    s = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in s)


def _sun(sc, name, direction, energy, color, angle_deg, shadow=True):
    d = bpy.data.lights.new(name, "SUN")
    d.energy = energy
    d.color = _hex(color)
    d.angle = math.radians(angle_deg)
    d.use_shadow = shadow
    o = bpy.data.objects.new(name, d)
    sc.collection.objects.link(o)
    o.rotation_euler = Vector(direction).normalized().to_track_quat("-Z", "Y").to_euler()
    return o


def light_rig(sc, samples=None):
    """Shared light rig. Returns nothing; call once per scene."""
    if is_octane():
        _sun(sc, "VT_Key", KEY_DIR, 5.5, "#FFD8AE", 12.0)            # big soft warm key, upper left
        _sun(sc, "VT_Fill", (-1.0, -0.7, -0.35), 1.5, "#DDE4F2", 25.0, shadow=False)  # cool fill from the right
        _sun(sc, "VT_Rim", (0.6, -1.0, -0.45), 1.1, "#CFE6FF", 4.0, shadow=False)     # thin back/rim light
    else:
        _sun(sc, "VT_Sun", KEY_DIR, 3.4, "#FFF1DC", 2.0)
        _sun(sc, "VT_Fill", (-1.0, 0.35, -0.15), 0.6, "#C9D6FF", 2.0, shadow=False)


def world(sc):
    w = bpy.data.worlds.new("VT_World")
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes.get("Background")
    if is_octane():
        # soft sky gradient for bounce light (not visible: film is transparent)
        nt = w.node_tree
        tc = nt.nodes.new("ShaderNodeTexCoord")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(tc.outputs["Generated"], sep.inputs[0])
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].color = (*_hex("#2A3350"), 1)
        ramp.color_ramp.elements[1].color = (*_hex("#AFC2E6"), 1)
        nt.links.new(sep.outputs[2], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], bg.inputs[0])
        bg.inputs[1].default_value = 0.55
    else:
        bg.inputs[0].default_value = (*_hex("#5A6A8A"), 1)
        bg.inputs[1].default_value = 0.5


def render_settings(sc, samples=None):
    if not is_octane():
        sc.render.engine = "BLENDER_EEVEE"
        sc.view_settings.view_transform = "Standard"
        return
    addon_utils.enable("cycles", default_set=True)
    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "OPTIX"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == "OPTIX"
        sc.cycles.device = "GPU"
    except Exception as e:  # no GPU: still render, just slower
        print("[looks] GPU unavailable, using CPU:", e)
        sc.cycles.device = "CPU"
    cy = sc.cycles
    cy.samples = samples or 192
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.02
    cy.use_denoising = True
    try:
        cy.denoiser = "OPTIX"
    except Exception:
        cy.denoiser = "OPENIMAGEDENOISE"
    cy.max_bounces = 8
    cy.diffuse_bounces = 4
    cy.glossy_bounces = 4
    cy.transmission_bounces = 8
    cy.volume_bounces = 0
    cy.sample_clamp_indirect = 10.0
    cy.use_fast_gi = False
    cy.seed = 7  # deterministic noise pattern
    sc.render.film_transparent = True
    vs = sc.view_settings
    vs.view_transform = "AgX"
    for look in ("AgX - Punchy", "Punchy", "AgX - Medium High Contrast", "Medium High Contrast"):
        try:
            vs.look = look
            break
        except Exception:
            continue
    vs.exposure = 0.25
    _bloom(sc)


def _bloom(sc, strength=0.35):
    """Compositor: bloom on RGB, then the ORIGINAL alpha is put back (tiles stay exact)."""
    ng = bpy.data.node_groups.new("VT_Comp", "CompositorNodeTree")
    sc.compositing_node_group = ng
    ng.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    rl = ng.nodes.new("CompositorNodeRLayers")
    glare = ng.nodes.new("CompositorNodeGlare")
    glare.inputs["Type"].default_value = "Bloom"
    glare.inputs["Threshold"].default_value = 1.0
    glare.inputs["Strength"].default_value = strength
    glare.inputs["Size"].default_value = 0.5
    setalpha = ng.nodes.new("CompositorNodeSetAlpha")
    try:
        setalpha.inputs["Type"].default_value = "Replace Alpha"
    except Exception:
        try:
            setalpha.mode = "REPLACE_ALPHA"
        except Exception:
            pass
    out = ng.nodes.new("NodeGroupOutput")
    ng.links.new(rl.outputs["Image"], glare.inputs["Image"])
    ng.links.new(glare.outputs[0], setalpha.inputs["Image"])
    ng.links.new(rl.outputs["Alpha"], setalpha.inputs["Alpha"])
    ng.links.new(setalpha.outputs[0], out.inputs[0])


def physical(nt, base_socket, kind="prop", bump_socket=None, roughness=0.55):
    """Principled material for the octane look. kind: prop | stone | foliage | metal | soft."""
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    p = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(base_socket, p.inputs["Base Color"])
    rough = {"prop": 0.5, "stone": 0.78, "foliage": 0.6, "metal": 0.32, "soft": 0.85}.get(kind, roughness)
    # micro roughness variation
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 14.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["To Min"].default_value = max(0.05, rough - 0.12)
    mr.inputs["To Max"].default_value = min(1.0, rough + 0.12)
    nt.links.new(noise.outputs["Fac"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], p.inputs["Roughness"])
    if kind == "metal":
        p.inputs["Metallic"].default_value = 0.85
    if kind in ("prop", "metal"):
        p.inputs["Coat Weight"].default_value = 0.18
        p.inputs["Coat Roughness"].default_value = 0.25
    if kind == "foliage":
        p.inputs["Subsurface Weight"].default_value = 0.15
        p.inputs["Subsurface Radius"].default_value = (0.2, 0.35, 0.1)
        p.inputs["Subsurface Scale"].default_value = 0.05
    if kind == "soft":
        p.inputs["Sheen Weight"].default_value = 0.3
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.25 if bump_socket is not None else 0.08
    bump.inputs["Distance"].default_value = 0.02
    bump.invert = bump_socket is not None  # mortar mask is 1 in the grooves
    nt.links.new(bump_socket if bump_socket is not None else noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], p.inputs["Normal"])
    nt.links.new(p.outputs[0], out.inputs["Surface"])
    return p
