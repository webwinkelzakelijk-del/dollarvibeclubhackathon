"""Render every Vibe Tribe asset in ONE Blender process (deterministic).
  blender -b --factory-startup -P art/blender/build_all.py -- [--look octane|flat] [--samples N] [--only slug,slug]
Writes art/renders/<slug>.png (+ _mask.png + .json). Then run `node art/compose.mjs`."""
import os, sys, time, runpy
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import vt_scene as vt

ROOMS = ["vestige", "breezedeploy", "vital", "colateral", "novafront", "hey-quad",
         "dollarvibeclub", "tommyyipxyz", "b2g-pomodoro", "yiplabs", "plaza"]
args = vt.parse_args()
only = [s for s in args.get("only", "").split(",") if s]
todo = only or ROOMS + ["@world"]
t_all = time.time()
for slug in todo:
    t0 = time.time()
    if slug == "@world":
        runpy.run_path(os.path.join(HERE, "world_slabs.py"), run_name="__main__")
        runpy.run_path(os.path.join(HERE, "world_plinths.py"), run_name="__main__")
    else:
        runpy.run_path(os.path.join(HERE, "rooms", f"{slug}.py"), run_name="__main__")
    print(f"[build_all] {slug:16s} {time.time() - t0:6.1f}s", flush=True)
print(f"[build_all] total {time.time() - t_all:6.1f}s")
