# H-3 · Brands on the map (`@/features/holo/blocks`)

```ts
import { mountBlocks, HUB_ID } from "@/features/holo/blocks";
const blocks = mountBlocks(map.layer("blocks"), {
  rooms, tier, camera: map.camera, requestRender: map.requestRender, setAnimating: map.setAnimating,
  onFrame: map.onFrame, timeUniform: map.timeUniform, cellToWorld: map.cellToWorld, cellSize: map.cellSize,
  groundY: map.groundY, camera3: map.camera3,
  onRoomView: (slug) => …, onOpenProfile: (slug) => openProfile(slug), onHover: (slug) => …,
});
```

* Host pointermove: `blocks.hover(blocks.pick(ndcX, ndcY))`. Click (no drag): `if (!blocks.click(x, y)) { const id = blocks.pick(x, y); id === HUB_ID ? home() : id ? blocks.focus(id) : blocks.focused && blocks.focus(null) }`.
* `blocks.focus(slug)` saves the exact camera (`camera3.getState`), flies in, shows the hologram panel (room art thumb) + mainframe pillar. `blocks.focus(null)` = "Back to map" (restores the saved camera).
* `blocks.mainframeAnchor()` → CSS px rect for the host's real DOM button (`aria-label="Meet the owner of NAME"`).
* SSE `room.placed`: `blocks.update(rooms); const ms = blocks.construct(slug)` (scan-line build, returns duration). `room.voted`: `blocks.update(rooms)` animates floors (every 10 net votes = +1 floor).
* Filters: `blocks.highlight(slugs | null)`. Sponsors (gold): `blocks.setSponsored(slugs)`. Tier: `blocks.setTier(t)`.
* ROOM ART is a DOM `<img>` laid over the 3D hologram frame (natural colours, never bloomed): `blocks.roomPanel()` gives its CSS px rect + reveal; `BlocksOverlay` renders it, so the host should mount `BlocksOverlay` (with `mainframeButton={false}` when it renders its own button).
* DOM: `<BlocksOverlay blocks hovered focused onBack onOpenProfile toasts />` (label chip, room-view HUD, "New neighbor moved in" toast) from `./BlocksOverlay`.

Draw calls: 4 (buildings incl. crowns, antennas and the hub = 1 InstancedMesh, light pools = 1 InstancedMesh, name holograms = 1 InstancedMesh, hub rings + beam = 1 merged mesh) + 1 hologram frame while a room view is open. Bodies are dark glass under the bloom threshold; only edges / antennas glow. No per-frame allocations; motion on wall-clock time; ambient motion = the shared `uTime`.

Harness: `/dev/holo-blocks` (`?focus=<slug>`, `?build=1`). Screenshots: `docs/holo/blocks/`.
Tooling: three.js r181 (InstancedMesh, ShaderMaterial, BufferGeometryUtils.mergeGeometries), GSAP (harness flyTo tween), H-1 WebAudio sounds (whoosh / open / close / toast). No glTF assets.
