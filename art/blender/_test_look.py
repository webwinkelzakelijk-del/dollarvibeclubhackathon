import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vt_scene as vt, vt_props as P
import world_slabs_lib as W
vt.begin(center_y=300)
W.build_slab(2)
P.desk("desk", (-1.0, -0.4), facing="x")
P.monitor("pc", (-1.15, -0.3), 0.72, facing="x")
P.tall_plant("pl", (1.2, 1.2))
P.chair("ch", (-0.4, -0.4), color="#3AA6A0")
vt.box("cube", (0.8, 0.8, 0.8), (0.8, -1.0, 0), vt.toon("cube", "#F2C06B"))
vt.finish("_looktest")
