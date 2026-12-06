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

## Storefronts (`./storefront/`)
Every brand building is a unique **storefront** facing the home camera (+z / south): ground-floor shopfront with two
display windows showing the brand's room art (thumbnail atlas, loaded on the first zoom-in), entrance door, fascia sign
band (the brand's sign plate: logo + name in Signs gold, leaning back so the raised camera reads it), awning / canopy /
marquee / portico, pilasters, upper floors with window patterns (punched, ribbon, curtain wall, tall arched, factory
grid, fins), setbacks, balconies, neon in the brand colour, and roof features (gardens, terraces, antennas, water
towers, dishes, solar, sawtooth, rooftop billboard, dome, spire).
* `archetypes.ts` (pure): 12 archetypes (tech HQ, creator studio, cafe, gallery, arcade, agency loft, fintech tower,
  boutique, bookstore, gym, telecom, workshop) from the category, refined by `profile.building` (style, rooftop, floors,
  facade, accent), varied by a per-slug seed; flagships (gold) are wider + taller with a gold crown.
* `kit.ts` (pure, allocation free): writes the parts of one building into a sink. LOD detail 0/1/2 per part.
* `index.ts`: 2 InstancedMeshes (boxes + tapered cylinders), ONE ShaderMaterial; per-building state (hover, build,
  gold, dim, ghost, flash, base, top) in a small float texture, so animation never re-uploads the parts.
* `shaders.ts`: toon day/night lighting (C-10 uniforms), cream edge lines, lit-window grids at night (staggered with
  the dusk lights), box-UV CC0 detail (`public/city3d/tex/holo-storefront-detail.webp`, built by
  `art/holo-stores/textures.mjs`, ambientCG CC0, recorded in `public/city3d/LICENSES.md`), construction scan, x-ray,
  room-view shell, cut, dim, snow.
* Height: `brandHeight()` = vote floors (every 10 net votes +1 floor) + the kit's base floors + flagship bonus.
* Buildings sit toward the back of their plot (`frontYard`): a sidewalk in front of each shopfront.
* X-ray: the original rule (roof / top band hidden -> shell) plus, zoomed in, the FASCIA of the hovered / searched
  brand; the hovered / searched brand itself never turns into a shell.

Draw calls: storefronts 2 (all brands), plus 4 (buildings incl. crowns, antennas and the hub = 1 InstancedMesh, light pools = 1 InstancedMesh, name holograms = 1 InstancedMesh, hub rings + beam = 1 merged mesh) + 1 hologram frame while a room view is open. Bodies are dark glass under the bloom threshold; only edges / antennas glow. No per-frame allocations; motion on wall-clock time; ambient motion = the shared `uTime`.

Harness: `/dev/holo-blocks` (`?focus=<slug>`, `?build=1`). Screenshots: `docs/holo/blocks/`.
Tooling: three.js r181 (InstancedMesh, ShaderMaterial, BufferGeometryUtils.mergeGeometries), GSAP (harness flyTo tween), H-1 WebAudio sounds (whoosh / open / close / toast). No glTF assets.
