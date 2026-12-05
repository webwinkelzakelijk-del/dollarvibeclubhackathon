# C-3 · Room transition (`@/features/holo/room`)

```ts
import { withRoom } from "@/features/holo/room";
const blocks = withRoom(mountBlocks(map.layer("blocks"), …), map, { rooms, reducedMotion, viewport, onOpenProfile });
blocks.focus(slug);                     // fly -> the building opens -> dive into the room
blocks.focus(slug, { instant: true });  // share link /p/<slug>: straight inside, no fly-in
blocks.focus(null);                     // BACK: dive out, building closes, exact previous camera
blocks.mainframeAnchor();               // CSS px rect for the host's "Meet the owner of NAME" button
blocks.roomFrame();                     // per-frame data for <RoomOverlay> (mounted by BlocksOverlay)
```

Sequence (≈2.3 s, wall clock): `camera3.flyTo` (1000 ms, existing arc + kinetic pass) → at 560 ms the open timeline
(1700 ms) starts and blends from the live, still-flying camera:
- C-2 `blocks.setRoomCut(slug, 0→1)`: the facade dissolves top-down with a teal cut (feature-detected).
- the cutaway shell (plinth + the two back walls, cream outlines, Shadows-tinted walls, teal cut on top) builds bottom-up.
- the camera dives: dolly zoom from the map's 34° lens to 2.5° while the visible size eases in log space, then
  blends into a true orthographic projection at the brief's fixed angle (2:1 dimetric = 30° elevation, heading on
  the nearest diagonal 45°+90°n). The room art (DOM `<img>`, SVG animation intact, never bloomed) is a projective
  `matrix3d` of its plane, so it stays glued to the shell floor during the whole dive and is pixel-exact at rest.
- veil: the neighbourhood darkens (one clip-space quad that also writes a depth just behind the room, so no
  neighbour can hide it) and blurs slightly (DOM backdrop blur with a hole, tier >= 2 only).
- gold brand sign above the room, owner card + "Back to map" bar, mainframe glow + the host's DOM hotspot.

Back = the same timeline in reverse (1100 ms), then `camera3.setState(saved)`. Escape too.

## 3D toon rooms (default; `?room=art` = the art diorama above)
`kit/build.ts` builds every room in code from a `RoomSpec` (`specFor(room)`): a 10 x 10 floor of chamfered tiles,
two panelled walls with cornices and teal light strips, a door, the owner's room art on a big wall screen, a brand
accent wall with the gold sign, the MAINFRAME as a real console (its screen corners anchor the host's DOM button)
and a kit picked from `profile.building.style` (else the category): studio, office, shop, tech, maker, lounge.
Look = the city's language: Canvas/Shadows toon fills (3-step ramp, light from the upper left; flat on tier 0-1),
cream crease lines (EdgesGeometry, like the building edges), teal strips/screens as the only emissives (bloom cap),
gold sign. Only the brand accent, the art, the sign text and the props differ per brand. It builds bottom-up with
the shell (uBuild clip); drag = a small orbit (±0.5 rad yaw, springs back to the brief's angle).
`?roomslow=N` stretches the whole transition (frame strips). Build cost ~40 ms (dev) at click time.

Cost while a room is open: +6 draw calls (veil, shell, toon, glow, lines, screen+sign) — 32 total inside, map
unchanged. Zero per-frame allocations. Reduced motion: instant.
Room screenshots via share links: `node e2e/room-kits.mjs <outDir> <slug…>`.
Frame strip: `BASE_URL=http://localhost:3303 node e2e/room-strip.mjs` (desktop + phone; `ONLY=phone`; `SLOW=4` default).
Screens: `docs/holo/room/`.
