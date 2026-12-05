# Mall materials + lighting (T-7)

```ts
import { getMallMaterials, boxUV, meshBoxUV, withTiling, applyMallLighting } from "@/features/terrace/materials";
```

## Materials
`const M = getMallMaterials(renderer, { quality })` returns shared instances (cached per renderer + quality):

| key | use | type |
|---|---|---|
| `floorStone` | light polished terrazzo walkways, 60 cm tile joints, clear-coat | Physical |
| `floorGranite` | dark polished granite plaza, 80 cm slabs | Physical |
| `floorWood` | oak floor, store interiors | Standard |
| `wallCladding` | charcoal cladding panels with joints (back walls, slab bands, bulkheads) | Standard |
| `metalBrushed` | brushed aluminium, anisotropic (frames, trims, shutter boxes) | Physical |
| `steelPainted` | dark powder-coated steel (posts, stairs, fascia backs) | Standard |
| `shutterRibbed` | ribbed roller shutter, horizontal slats (closed units) | Standard |
| `stepGrooved` | grooved escalator / stair treads (grooves along world Z; `rotateFloor` for X) | Standard |
| `concreteColumn` | smooth light concrete (columns, soffits) | Standard |
| `fabric` | grey fabric with sheen (benches, interiors) | Physical |
| `glass` / `glassTinted` | fresnel glass with env reflections (shopfronts, railings / lift shafts) | Physical |
| `chrome`, `rubber`, `ceilingWhite` | untextured trims | Standard |

`M.ready` resolves when every texture has loaded; `M.maps.<set>.{albedo,normal,orm}` for custom materials.

**Tiling is real-world**: textures repeat per world unit (1 unit = 5 m). Give the geometry world-unit UVs:
- `boxUV(geometry)` for geometry already in world space (merged `Parts` output, translated BoxGeometry),
- `meshBoxUV(mesh)` for a positioned mesh (bakes `matrixWorld`),
- or `withTiling(M.floorStone, widthUnits, depthUnits)` for stock 0..1-UV geometry (clones the material).

Note: these materials are NOT vertex-coloured; the shared city material's per-vertex colour / `aEmit` trick
does not apply. Put textured surfaces (walkways, plaza, cladding, frames, shutters, treads) in their own
merged mesh per material (one draw call per material) and keep emissive LED/sign parts on the city material.

## Lighting
```ts
const L = applyMallLighting(scene, renderer, quality, { lights: true, environment: true, toneMapping: true });
L.fitShadow(new THREE.Box3().setFromObject(mallGroup));
L.addPractical(pos);           // warm point light, budget 0/4/8 by quality
await L.post(camera);          // composer: high = bloom + grade/vignette + OutputPass + SMAA; medium = no bloom; low = none
L.render(camera); L.setSize(w, h); L.setDaylight(0..1); L.dispose();
```
A host that owns its own sun/post can pass `{ lights: false }` and just skip `post()`.

Test scene: `node art/textures/test-scene.mjs <outDir>` (PW_CORE = playwright-core index.mjs, CHROME = chrome.exe).
Rebuild textures: `node art/textures/fetch.mjs && python -I art/textures/process.py` (settings in `art/textures/sets.json`).
