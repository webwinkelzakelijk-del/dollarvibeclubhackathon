"""Render the city-mode building kit (styles x ground/floor, roofs) with the octane look.
  blender -b --factory-startup -P art/blender/city_kit.py -- [--only glass-tower,roof-flat]
Writes art/renders/city/<part>.png (+ -mask.png, -lights.png, .json anchors).
Then: node art/city-pack.mjs  -> public/city/*.webp + manifest.json"""
import os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import vt_scene as vt
import vt_city as C

OUT = os.path.join(HERE, "..", "renders", "city")
args = vt.parse_args()
only = [s for s in args.get("only", "").split(",") if s]


def want(name):
    return not only or any(name == o or name.startswith(o + "-") for o in only)


t_all = time.time()
for style, (ground, floor) in C.STYLES.items():
    for part, fn in (("ground", ground), ("floor", floor)):
        name = f"{style}-{part}"
        if not want(name) and not want(style):
            continue
        t0 = time.time()
        vt.begin(floor=False, lines=False)
        a = fn()
        C.render_part(name, OUT, anchors={k: v for k, v in a.items() if v is not None})
        print(f"[city] {name:24s} {time.time() - t0:5.1f}s", flush=True)
for roof, fn in C.ROOFS.items():
    name = f"roof-{roof}"
    if not want(name):
        continue
    t0 = time.time()
    vt.begin(floor=False, lines=False)
    a = fn()
    C.render_part(name, OUT, anchors=a, masks=True, lights=roof in ("terrace", "antenna", "billboard", "dome"))
    print(f"[city] {name:24s} {time.time() - t0:5.1f}s", flush=True)
print(f"[city] total {time.time() - t_all:.1f}s")
