# Vibe Tribe city kit (Lane E -> Lane K)

Everything here is rendered by code (Blender, `art/blender/city_kit.py`, octane-look
Cycles preset, same camera/light as the rooms) and packed by `art/city-pack.mjs`.
`manifest.json` is the source of truth for file names, sizes and anchors.
All coordinates are **room-canvas px** (512 per cell). In the world (TILE_W = 256) draw
everything at **s = TILE_W / 512 = 0.5**.

## Geometry contract
- **Cell**: the 512 x 256 diamond, top (256,0) right (512,128) bottom (256,256) left (0,128)
  on a TILE canvas (512 x 256) — used by city tiles (roads, sidewalk, park, water, lot).
- **Block** (building footprint): the cell diamond inset to **76 %**, centred.
- **Heights**: ground floor **56 px**, every further floor **44 px** (canvas px).
- **Part canvas** (buildings): **512 x 512**, the CELL's top vertex at **(256, 256) at the
  part's BASE elevation** — i.e. exactly the room-art canvas, so `roomArtBox(x, y)` is the
  box of the ground floor. A part with base elevation `e` px is drawn at the same box
  shifted up by `e * s`:
  - `<style>-ground`: e = 0
  - `<style>-floor` k (k = 1 .. floors-1): e = 56 + 44*(k-1)
  - `roof-<rooftop>`: e = 56 + 44*(floors-1)
  Draw bottom -> top (ground, floors, roof). Floors and roofs reach 2 px below their base,
  so stacks have no hairline seams.
- `floors` = `profile.building.floors` + `towerTiles(netVotes) - 1` (vote growth = floors).

## Building parts (per style: glass-tower, office, brick-loft, storefront, studio, landmark)
| File | What |
|---|---|
| `<style>-ground.webp` | ground floor: entrance, glass shopfront/lobby, holo sign band (front-left face), lit interior hint |
| `<style>-floor.webp` | one stackable floor |
| `<part>-mask.webp` | white + **alpha** where the brand colour applies (LED lines, accent panels, holo sign, screens) |
| `<part>-lights.webp` | night: lit windows only |
| `roof-<flat|garden|terrace|antenna|billboard|dome>.webp` (+ `-mask`, `-lights`) | rooftops (flat = landing pad with light ring) |

Futuristic reading of the styles: glass-tower = rounded glass tower with LED edge lines;
office = white composite with ribbon glazing + light bands; brick-loft = terracotta panel
loft with green terraces; storefront = curved glass retail podium + holo sign; studio = media
cube with an LED screen facade; landmark = sculptural white building with arched openings.

### Brand tint + night (exact CSS recipe; `art/city-lib.mjs` emulates it for the contact sheet)
```html
<div class="part" style="background-image:url(<part>.webp)">
  <!-- brand colour, only where the mask is -->
  <div class="tint" style="background:var(--brand); -webkit-mask-image:url(<part>-mask.webp); mask-image:url(<part>-mask.webp);
       mix-blend-mode:multiply"></div>
  <!-- night only: the same tint again with screen (LEDs glow) + the lit windows -->
  <div class="glow"   style="...same as .tint...; mix-blend-mode:screen"></div>
  <div class="lights" style="background-image:url(<part>-lights.webp); mix-blend-mode:screen"></div>
</div>
```
Night: put `filter: brightness(.42) saturate(.9)` (slightly blue) on the `.part` image only,
not on `.glow` / `.lights`. Use `isolation:isolate` on the part wrapper.
Quality tiers: low = no `.glow`/`.lights` (use day image + filter); medium/high = full.

### Anchors (manifest)
- `styles.<style>.ground.sign`: 4 points [tl, tr, br, bl] of the empty sign band on the
  front-left face (part-canvas px) — skew the HTML/SVG sign text onto it (`matrix()` from 3 points).
- `styles.<style>.<part>.logo`: 4 points of a square logo area on the front-right face, upper
  part of that piece (use the topmost floor's).
- `roofs.billboard.billboard`: the empty billboard quad.
