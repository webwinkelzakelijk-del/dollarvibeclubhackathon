"""World pieces for the map renderer (Lane C): the slab body under a room tile and
a stackable tower segment. Same camera/light/look as the rooms, but the canvas is
shifted so the floor diamond's TOP vertex sits at canvas (256, 0):
  diamond top (256,0) right (512,128) bottom (256,256) left (0,128).
The diamond stays transparent (room art draws the floor); only the two visible
side faces are rendered.
  slab-base    : stone band over an earth/rock layer, 56 px tall (2 x SLAB_HEIGHT)
  slab-segment : stone band only, 28 px tall (SLAB_HEIGHT)
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vt_scene as vt
import world_slabs_lib as W

for slug, layers in (("slab-base", 2), ("slab-segment", 1)):
    vt.begin(floor=False, center_y=128, lines=False)
    W.build_slab(layers)
    vt.finish(f"world-{slug}")
