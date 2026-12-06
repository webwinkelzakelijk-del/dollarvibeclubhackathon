# R-1 · Walk-in brand space (`@/features/holo/space3d`)

```ts
import { withSpace } from "@/features/holo/space3d";      // client only (three.js)
const blocks = withSpace(withRoom(mountBlocks(…), map, …), map, { rooms, canvas, viewport, tier, onOpenProfile });
blocks.enterSpace();          // from the first room view: push through the room's door into the brand space
blocks.exitSpace();           // back to the first room view (Back / Escape); Escape again -> the city
```
DOM: `<SpaceOverlay space={blocks} focused={roomView} profileOpen={!!profile} />` (STEP INSIDE button + door hotspot,
portal flash, name tags, interaction chips, info card, Back). Both are wired in `src/components/world/holo/HoloWorld.tsx`.

## Flow
First room view (C-3, unchanged; mainframe -> profile still works) -> **STEP INSIDE** (chamfered gold button, or the
gold door hotspot on the room's door) -> the camera pushes from C-3's iso pose through the room's door (dolly + lens
widening, kinetic pulse, door-shaped teal iris) -> cut to the space's entrance -> pull back into the follow camera.
Back / Escape reverses it (push out of the space's entrance, flash, pull back out of the room's door).
`?roomslow=N` slows both transitions (frame strips); reduced motion = instant.

## The space
Zones on a grid, presets by plan: **S** (Starter, 16x16 m: lobby, meeting, showcase, lounge), **M** (Pro, 25.5x17 m,
+ stage, 2nd showcase), **L** (Flagship, 27x27 m: wide stage, 2 meeting rooms, gallery, 2 lounges). Default size:
`spec.size` > `spec.plan` > premium (gold) brand = M > S; `?spacesize=S|M|L` for reviews.
- LOBBY: brand wall (gold sign, logo, lobby screen with the room art), reception desk, doorbell panel, mainframe
  console (-> profile), entrance + plants. SHOWCASE: product plinths (cards with links), screen, posters.
  MEETING: table for 8 + big screen. LOUNGE: sofas, coffee table, lamp, plants. STAGE: stage, screen wall, stools.
- Everything procedural and merged: 1 toon mesh, 1 glow mesh, 1 crease-line mesh, 1 atlas mesh (one 1024 canvas),
  1 plane per screen slot, 2 for all avatars (instanced body + cream outline), 2 rings. Inside: ~26 draw calls incl.
  the map's post passes (budget < 40). Outer walls fold down (cutaway) on the side the camera looks through.
- Movement: click / tap the floor (A* on a 0.5 m grid + line-of-sight smoothing), WASD / arrows (camera-relative,
  slides along obstacles), drag = orbit, wheel / pinch = zoom, two fingers = orbit. Q / E rotate.

## API for R-2 / R-3 (`./types.ts`, also via `spaceBus` from `./bus` without host plumbing)
- R-2: `applySpec(spec: BrandSpaceSpec)` (rebuilds in place), `spec()`.
- R-3: `setAvatars([{ id, name, color, x, z, heading, seat, speaking, role }])` (space-local metres, eased),
  `setSelf({ id, name, color })`, `on("self", cb)` (~10 Hz while moving), `on("zone" | "interact" | "stand" | "space")`,
  `screenSlots()` + `setScreenSource(slotId, HTMLVideoElement | canvas | image | url | null, { mirror })`
  (video textures; null = the owner media again), `seats()`, `zones()`, `zoneAt(x, z)`, `sit(id)`, `stand()`,
  `walkTo(x, z)`, `useSpot(id)`, `spots()`, `dismiss()`.
- Interactions emit `interact` with `kind`: `doorbell` | `seat` | `screen` | `plinth` | `mainframe` | `exit`.

Frame strip: `BASE_URL=http://localhost:3401 node e2e/space-strip.mjs` (desktop + phone; `ONLY=phone`, `SIZE=L`).
Screens: `docs/holo/space/`.
