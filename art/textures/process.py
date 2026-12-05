"""T-7 — turn the fetched CC0 ambientCG sets (art/vendor/textures/<id>/) into the mall's tileable WebP maps.

  python -I art/textures/process.py            (after: node art/textures/fetch.mjs)

Per material in art/textures/sets.json it writes public/city3d/textures/<name>_{albedo,normal,orm}.webp:
  albedo  sRGB colour (optional grey-down / tone remap / rotate), tile JOINTS painted in where requested
  normal  OpenGL tangent-space normal (ambientCG NormalGL) + joints / grooves carved in
  orm     R = ambient occlusion (or cavity from displacement), G = roughness (remapped), B = metalness
All maps stay tileable: joints sit on the texture border (half on each side) and grooves use an integer count.
"""
import json
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
VENDOR = os.path.join(ROOT, "art", "vendor", "textures")
OUT = os.path.join(ROOT, "public", "city3d", "textures")
SETS = json.load(open(os.path.join(HERE, "sets.json"), encoding="utf8"))


def load(src, kind, size, mode="RGB"):
    p = os.path.join(VENDOR, src, f"{src}_1K-JPG_{kind}.jpg")
    if not os.path.exists(p):
        return None
    im = Image.open(p).convert(mode)
    if im.size != (size, size):
        im = im.resize((size, size), Image.LANCZOS)
    return np.asarray(im).astype(np.float32) / 255.0


def joint_mask(size, n, px):
    """1 inside a grout joint, 0 on the tile; joints straddle the border so the map tiles."""
    cell = size / n
    i = np.arange(size, dtype=np.float32)
    d = np.abs(((i + cell / 2) % cell) - cell / 2)  # distance to nearest joint line
    line = np.clip((px / 2 + 0.5 - d), 0, 1)  # antialiased 1-px edge
    mx = np.maximum(line[None, :], line[:, None])
    return mx


def joint_profile(size, n, px):
    """signed slope of the joint bevel (for the normal map): x and y components."""
    cell = size / n
    i = np.arange(size, dtype=np.float32)
    off = ((i + cell / 2) % cell) - cell / 2  # -cell/2..cell/2, 0 at the joint
    w = px / 2 + 1.5
    slope = np.where(np.abs(off) < w, -np.sign(off) * (1 - np.abs(off) / w), 0.0)
    return slope


def process(name, cfg):
    src, size = cfg["src"], cfg["size"]
    col = load(src, "Color", size)
    nrm = load(src, "NormalGL", size)
    rgh = load(src, "Roughness", size, "L")
    ao = load(src, "AmbientOcclusion", size, "L")
    met = load(src, "Metalness", size, "L")
    disp = load(src, "Displacement", size, "L")
    if ao is None:
        # cavity from displacement: darker in the low spots, mild
        ao = np.ones((size, size), np.float32) if disp is None else np.clip(0.75 + 0.5 * (disp - disp.mean()), 0.55, 1.0)
    if rgh is None:
        rgh = np.full((size, size), 0.5, np.float32)
    if met is None:
        met = np.zeros((size, size), np.float32)
    if "metal" in cfg:
        met = np.full((size, size), float(cfg["metal"]), np.float32)

    a = cfg.get("albedo", {})
    if a.get("gray") is not None:
        g = (col @ np.array([0.2126, 0.7152, 0.0722], np.float32))[..., None]
        col = col * (1 - a["gray"]) + g * a["gray"]
    if a.get("levels"):
        lo, hi = a["levels"]
        col = np.clip((col - lo) / (hi - lo), 0, 1)
    if a.get("map"):
        # remap the luminance range of the (greyed) texture into [lo, hi] (sRGB values)
        lo, hi = a["map"]
        l = col.mean(axis=2, keepdims=True)
        l0, l1 = np.percentile(l, 2), np.percentile(l, 98)
        t = np.clip((col - l0) / max(1e-3, l1 - l0), 0, 1)
        col = lo + t * (hi - lo)
    if a.get("gain"):
        col = np.clip(col * a["gain"], 0, 1)

    # roughness remap: r' = base + scale * (r - mean)  ([base, spread])
    base, spread = cfg.get("rough", [0.5, 0.2])
    rgh = np.clip(base + spread * (rgh - rgh.mean()) / max(1e-3, rgh.std() * 2), 0.03, 1.0)

    # normal as vectors in [-1,1]
    nv = nrm * 2 - 1

    b = cfg.get("bump")
    if b:
        # extra relief from a height field (displacement, or the albedo luminance) - tileable central differences
        h = disp if (b.get("from") == "disp" and disp is not None) else col.mean(axis=2)
        h = (h - h.mean()) / max(1e-3, h.std())
        gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5
        gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5
        nv[..., 0] -= b["strength"] * gx
        nv[..., 1] += b["strength"] * gy

    j = cfg.get("joints")
    if j:
        m = joint_mask(size, j["n"], j["px"])
        col = col * (1 - m[..., None]) + j["color"] * m[..., None]
        rgh = rgh * (1 - m) + j["rough"] * m
        ao = ao * (1 - 0.5 * m)
        sx = joint_profile(size, j["n"], j["px"])  # along columns (x)
        nv[..., 0] += j["depth"] * sx[None, :]
        nv[..., 1] -= j["depth"] * sx[:, None]
    gr = cfg.get("grooves")
    if gr:
        # escalator tread: n parallel grooves along V (ridges run along the step length)
        x = np.arange(size, dtype=np.float32) / size * gr["n"] * 2 * np.pi
        h = np.cos(x)
        nv[..., 0] += gr["depth"] * np.sin(x)[None, :] * 0.5
        ao = ao * (0.8 + 0.2 * (0.5 + 0.5 * h))[None, :]
        col = col * (0.75 + 0.25 * (0.5 + 0.5 * h))[None, :, None]
        rgh = rgh * (0.85 + 0.15 * (0.5 - 0.5 * h))[None, :]
    l = np.linalg.norm(nv, axis=2, keepdims=True)
    nv = nv / np.maximum(l, 1e-4)
    nrm = nv * 0.5 + 0.5

    rot = cfg.get("rotate")
    if rot:
        k = rot // 90
        col, nrm, rgh, ao, met = (np.rot90(x, k) for x in (col, nrm, rgh, ao, met))
        # rotating a tangent-space normal map by 90 deg CCW: (x, y) -> (-y, x)
        nx, ny = nrm[..., 0] * 2 - 1, nrm[..., 1] * 2 - 1
        for _ in range(k % 4):
            nx, ny = -ny, nx
        nrm = np.stack([nx * 0.5 + 0.5, ny * 0.5 + 0.5, nrm[..., 2]], axis=2)

    os.makedirs(OUT, exist_ok=True)

    def save(arr, suffix, q, lossless=False):
        im = Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8))
        p = os.path.join(OUT, f"{name}_{suffix}.webp")
        im.save(p, "WEBP", quality=q, method=6, lossless=lossless)
        return os.path.getsize(p)

    sizes = [save(col, "albedo", 80), save(nrm, "normal", 82), save(np.stack([ao, rgh, met], axis=2), "orm", 78)]
    return sizes


total = 0
only = sys.argv[1:]
for name, cfg in SETS.items():
    if only and name not in only:
        continue
    s = process(name, cfg)
    total += sum(s)
    print(f"{name:15s} {cfg['size']:5d}px  albedo {s[0]//1024:4d} KB  normal {s[1]//1024:4d} KB  orm {s[2]//1024:4d} KB")
grand = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
print(f"written {total/1024:.0f} KB; public/city3d/textures total {grand/1024:.0f} KB (budget 2560 KB)")
