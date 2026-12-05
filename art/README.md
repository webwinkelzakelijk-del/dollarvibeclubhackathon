# Vibe Tribe art pipeline (Lane E)

Blender 5.2 renders every room, the Tribe Center plaza and the world pieces with ONE
shared camera, light rig and look; Node then composes each render with animated SVG
layers into a single self-contained SVG per room.

```
art/blender/vt_scene.py      shared scene builder: camera, look hook, materials, mesh helpers,
                             anchors (projected 2D frames for overlays), mainframe box, mask pass
art/blender/looks.py         --look octane (default; Cycles GPU/OptiX, AgX Punchy, bloom) | flat (EEVEE)
art/blender/vt_props.py      furniture / props
art/blender/vt_pavilion.py   branded pavilion shell: brand wall, lightbox sign, frame, kiosk mainframe, people
art/blender/rooms/<slug>.py  one builder per seed room + plaza.py
art/blender/build_all.py     renders everything in one Blender process (prints per-asset time)
art/blender/world_plinths.py / world_slabs.py / decor.py / hero.py / calibrate.py
art/overlays/<slug>.mjs      animated SVG layer per room (CSS @keyframes only, no scripts)
art/overlays/_lib.mjs        quad placement (affine matrix from anchors), glows, helpers
art/overlays/_pavilion.mjs   shared sign (flicker-on + sweep) and kiosk screen layers
art/compose.mjs              render + overlay -> src/db/seed-art/<slug>.svg/.json, public/world/plaza-*.svg
art/world-assets.mjs, ground-tiles.mjs, decor-sheet.mjs, contact-sheet.mjs, hero-post.mjs
art/check-alignment.mjs      proves the camera calibration (+-1 px)
art/renders/                 committed renders (PNG) + anchors JSON, so compose runs without Blender
```

## Commands (from the repo root)

```sh
npm install
B="C:/Program Files/Blender Foundation/Blender 5.2/blender.exe"

# 1. camera calibration proof (bare floor alpha mask vs the template diamond)
"$B" -b --factory-startup -P art/blender/calibrate.py
node art/check-alignment.mjs                      # prints PASS per vertex + "ALIGNMENT OK"

# 2. render all rooms + plaza + world pieces (octane look, ~4-5 min on an RTX 2060 SUPER)
"$B" -b --factory-startup -P art/blender/build_all.py
#    options:  -- --only tommyyipxyz,plaza   --look flat   --samples 96

# 3. compose the animated SVGs (WebP q85 raster + overlay; validates XML + safety)
node art/compose.mjs                              # or: node art/compose.mjs vital plaza

# 4. world pieces for the map renderer (see public/world/README.md for offsets)
node art/world-assets.mjs                         # plinths, segments, lot, (old) slabs
node art/ground-tiles.mjs                         # seamless ground tiles
"$B" -b --factory-startup -P art/blender/decor.py && node art/decor-sheet.mjs

# 5. proof + marketing
node art/contact-sheet.mjs                        # docs/art/contact-sheet.png (+ -day)
"$B" -b --factory-startup -P art/blender/hero.py -- --variant both --samples 160
node art/hero-post.mjs                            # public/world/og-world.png (1200x630)

# dev helpers
node art/snapshot.mjs <slug> [scale] [night|day]  # static frame of a composed SVG via resvg
node art/preview.mjs <slug>                       # render on the dark canvas
```

## How it fits together

- **Camera**: orthographic, rotation (60°, 0°, 45°) = true 2:1 dimetric; ortho scale =
  4·√2 per 4-unit tile, shifted so the floor centre lands at canvas (256, 384). The
  bare-floor check measures every vertex within ±1 px and zero pixels outside the diamond.
- **Look** (`looks.py`): Cycles + OptiX, 192 samples adaptive + OptiX denoiser, AgX
  Punchy, soft warm key from the upper left (shadows fall down-right), cool fill from the
  right, thin rim, soft sky bounce, film transparent, bloom on RGB with the original
  alpha put back. No DOF/volumetrics on tiles (pixel-exact). `--look flat` = EEVEE toon preview.
- **Anchors**: room scripts register planar rectangles (screens, signs) and points.
  Under the ortho camera a rectangle maps to a parallelogram exactly, so overlays draw
  flat in a local W x H box and are placed with one `matrix()`.
- **Mask pass**: a second, cheap EEVEE render of only the anchored surfaces (everything
  else holdout) becomes an SVG `<mask>`, so props in front of a screen stay in front of
  its animation.
- **Mainframe**: the kiosk's 8 bounding-box corners projected through the camera
  (+4 px pad) -> `src/db/seed-art/<slug>.json` `{ mainframe: {x,y,w,h} }`.
- **Seed**: `src/db/seed-art.ts` `seedArtFor(slug)` reads those files; `src/db/seed.ts`
  uses it with a fallback to `placeholderArt`.
- **Sizes**: each room SVG is ~58-80 KB (1024 px WebP for the 512 canvas + vectors).
- WaveSpeed hero banners were skipped: `C:\Users\Kevin\.secrets\wavespeed.key` does not exist.
