"""Calibration: render ONLY the bare floor (room = 1 tile, plaza = 2x2) so
art/check-alignment.mjs can compare the alpha mask corners to the template diamond."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vt_scene as vt

for tiles, slug in ((1, "_calib_room"), (2, "_calib_plaza")):
    vt.begin(tiles=tiles)
    vt.bpy.context.scene.render.use_freestyle = False
    vt.bpy.context.scene.render.resolution_x = vt.CANVAS * tiles  # 1 px = 1 canvas unit
    vt.bpy.context.scene.render.resolution_y = vt.CANVAS * tiles
    vt.finish(slug)
