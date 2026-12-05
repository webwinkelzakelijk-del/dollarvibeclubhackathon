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

Cost while a room is open: +2 draw calls (veil + shell). Zero per-frame allocations. Reduced motion: instant.
Frame strip: `BASE_URL=http://localhost:3303 node e2e/room-strip.mjs` (desktop + phone; `ONLY=phone`).
Screens: `docs/holo/room/`.
