# Vibe Tribe 3D city kit (`kit.glb`)

Script-built in Blender (`art/blender/city3d/kit.py`, reusing the 2D kit's geometry code),
exported with Blender's glTF exporter, then optimised by `art/city3d-optimize.mjs`
(dedup, prune, weld, quantize, **meshopt**; names untouched). `manifest.json` lists every
node, its triangle count, which contract materials it uses, and the origin/orientation rules.

Contract: `src/lib/city3d.ts` — 1 unit = 1 cell, Y up, block footprint 0.76 (centred),
ground floor 0.22, floor 0.16. Front-left facade = **+Z face**, front-right = **+X face**.

## Load (three.js)
```ts
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const kit = await loader.loadAsync("/city3d/kit.glb");
const part = (name: string) => kit.scene.getObjectByName(name)!; // e.g. "glass-tower__ground"
```
Node transforms are identity (POSITION is not quantized), so `part.clone()` +
`position.set(...)` is safe. Ambient occlusion is baked into one shared 1024 px WebP atlas
(`occlusionTexture`, **TEXCOORD_1**) -> GLTFLoader sets `material.aoMap` automatically;
TEXCOORD_0 holds the 0..1 UVs of the Sign/Logo/Billboard quads. Materials are single-sided.
Each node is one Mesh (multi-material) or a Group of primitives, one per material. Clone per
building, or build InstancedMeshes per (node, material) primitive and colour instances with
`setColorAt` for `Brand_Primary` / `Brand_Accent` / `LED_Brand` (keep draw calls ≤ 150).

## Materials the scene re-tints
| Material | Runtime |
|---|---|
| `Brand_Primary` | facade cladding (glass-tower slab bands + canopy, office/studio cladding, storefront canopy + upper floors) -> `building.facade ?? brand.primary` |
| `Brand_Accent` | umbrellas, planters, billboard frame, finials -> `building.accent ?? brand.accent` |
| `LED_Brand` | emissive LED lines / studio screen panels -> emissive = brand.primary |
| `Windows_Lit` | window panes; emissive warm, scale `emissiveIntensity` with night (0 by day) |
| `Glass` | glass volumes (dark, reflective; give it an envMap) |
| `Sign_Face` | holo sign quad on the ground floor (+Z face): CanvasTexture with signText |
| `Logo_Face` | logo quad on the +X face of every part: texture from brand.logo |
| `Billboard_Face` | roof__billboard panel |
Neutral materials are named `M_*` (surfaces) and `E_*` (fixed emissive: lane glow, lamps,
beacons, teal plaza edge).

## Nodes
Buildings: `<style>__ground`, `<style>__floor` for glass-tower, office, brick-loft,
storefront, studio, landmark; roofs `roof__flat` (landing pad), `roof__garden`,
`roof__terrace`, `roof__antenna` (spire + beacon), `roof__billboard`, `roof__dome`.
City: `road__straight`, `road__crosswalk`, `road__cross`, `sidewalk__block` (pavers + curb
ring under a building), `park__tile`, `water__open`, `quay__edge`, `lot__for_lease`,
`plaza__center` (2x2, the gold arch on a glass tile with a teal light edge = the Vibe Tribe
mark in 3D), `maglev__track`.
Props: `prop__flyer_1..4`, `prop__drone`, `prop__maglev_head`, `prop__maglev_car`,
`prop__hoverboat`, `prop__tree`, `prop__tree_big`, `prop__lamp`, `prop__bench`, `prop__car`,
`prop__boat`.

## Rebuild
```sh
"C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --factory-startup -P art/blender/city3d/kit.py
node art/city3d-optimize.mjs && node art/city3d-manifest.mjs
```

## Library packs (lazy-loaded, CC0 + procedural)
`manifest.json -> library` indexes every library asset: `{ category, pack, tris, size: [x, y, z]
in cells, origin: "foot" | "centre", source }`, plus `packs.<category> = { file, bytes, nodes }`.
Load a pack only when its category is needed (same GLTFLoader + MeshoptDecoder as the kit):
```ts
const lib = (await fetch("/city3d/manifest.json").then((r) => r.json())).library;
const pack = await loader.loadAsync(`/city3d/${lib.packs.nature.file}`);
const tree = pack.scene.getObjectByName("tree__tree_oak")!.clone();
tree.position.set(gx + 0.8, 0, gy + 0.8);                 // foot on the ground
tree.rotation.y = rand() * Math.PI * 2;                   // free rotation for nature/props
```
Placement rules:
- **Scale is already final** (1 unit = 1 cell): cars ~0.24 long, trees ~0.3–0.6 tall, people
  ~0.1, lamps ~0.48, boats 0.3–1.0, maglev cars ~0.5, `maglev_track__*` = 1 cell.
- **Vehicles, boats, flyers and maglev cars face +X**; rotate about Y by -90° to drive along +Z.
  Flyers (`flyer__*`) have their origin at the craft centre — set `position.y` to the sky lane.
- **Buildings** (`building__*`): whole buildings fitted to the 0.76 block (origin = block ground
  centre), heights vary (skyscrapers up to ~2.5). Brand tint via `Brand_Primary` like the kit.
- **Materials**: one shared palette for kit + library (`L_*` neutral, `P_*` car paints,
  `C_*` clothing, `Glass`, `Windows_Lit`, `Brand_*`, `LED_Brand`, `L_Light` warm emissive) — so
  merging per material keeps draw calls low across the whole city.
- Contact sheets: `docs/art/library-<category>.png`. Licences: `LICENSES.md`.
