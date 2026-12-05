# World pieces (Lane E) — how to align them

All pieces use the room camera (orthographic, true 2:1 dimetric) and the same light
(key from the upper left, shadows down-right). Sizes below are in **canvas px at
512 scale** (the room canvas). `@2x` files are the same canvas at 1024 px.
At the world's `TILE_W = 256`, draw every 512-canvas image at half size (scale 0.5).

## Room art and the plaza (reference)
| File | Canvas | Diamond top vertex | Diamond |
|---|---|---|---|
| room art (`/api/art/<versionId>`) | 512 x 512 | (256, 256) | top (256,256) right (512,384) bottom (256,512) left (0,384) |
| `plaza-night.svg`, `plaza-day.svg` (`plaza.svg` = night) | **1024 x 1080** | (512, 512) | top (512,512) right (1024,768) bottom (512,1024) left (0,768). The extra 56 px at the bottom hold the plaza's OWN plinth sides (night: smoked glass + glowing edge; day: slate + warm-white edge, matching `plinth-night/day.webp`), so draw NO plinth under the plaza. Night and day differ (sides + glow strength): cross-fade the two like the plinths. Use `plazaArtBox()` for left/top/width and set height = width * 1080/1024 (the diamond positions are unchanged). |

`iso.ts` `roomArtBox(x, y)` / `plazaArtBox()` place these exactly.

## Plinths — business district (drawn UNDER each room) — USE THESE
| File | Canvas | Diamond top vertex | Visible body |
|---|---|---|---|
| `plinth-night.webp` (+`@2x`) | 512 x 512 | **(256, 0)** | dark smoked-glass sides, **56 px**, luminous warm top edge (soft glow) + faint base line |
| `plinth-day.webp` (+`@2x`) | 512 x 512 | **(256, 0)** | slate-grey matte sides (left lighter), **56 px**, warm-white top edge |
| `segment-night.webp` / `segment-day.webp` (+`@2x`) | 512 x 512 | **(256, 0)** | one tower segment, **28 px** (= `SLAB_HEIGHT`) |

Cross-fade night/day by stacking both images and animating opacity (identical geometry).
Brand-coloured edge on hover/selection: stroke the polyline (0,128) (256,256) (512,128) in the
plinth canvas (i.e. the two front floor edges) with the brand colour; placement maths as below.

## Slabs — earlier stone/earth look (kept for compatibility, superseded by plinths)
| File | Canvas | Diamond top vertex | Visible body |
|---|---|---|---|
| `slab-base.webp` (+`@2x`) | 512 x 512 | **(256, 0)** | side faces from the two front edges down **56 px** (blue-grey stone band 28 px over a brown earth/rock layer 28 px) |
| `slab-segment.webp` (+`@2x`) | 512 x 512 | **(256, 0)** | stone band only, **28 px** (= `SLAB_HEIGHT`) |

The diamond itself is transparent (the room draws its floor); only a 2 px cream
paver-edge highlight runs along the two front edges (left (0,128) -> bottom (256,256) -> right (512,128)).

Placement for cell (x, y) in world space (TILE_W = 256, scale s = TILE_W / 512 = 0.5):
```
const t = cellTop(x, y);                    // diamond top vertex in world space
// slab image box: its (256, 0) must land on t
left = t.x - 256 * s;  top = t.y - 0 * s;  width = height = 512 * s;
```
Tower of N tiles (`towerTiles(netVotes)`): the room floor is lifted by
`(N - 1) * SLAB_HEIGHT * s` world px. Draw, from the bottom up (painter's order):
1. `slab-base` with its top at the lowest level: `top = t.y + (N-1) * 28 * s`
2. for k = N-2 .. 0: `slab-segment` at `top = t.y + k * 28 * s`
3. the room art box shifted up by `(N-1) * 28 * s`.

## Open lot
| File | Canvas | Diamond top vertex |
|---|---|---|
| `lot-empty.webp` (+`@2x`) | 512 x 512 | **(256, 256)** — same canvas as room art, use `roomArtBox(x, y)` |
| `lot-empty.svg` | same, animated (marching dashes + breathing glow) | (256, 256) |

Regenerate: `node art/world-assets.mjs` (after `blender -b -P art/blender/world_slabs.py`). See `art/README.md`.

## Ground tiles (between / around plots) — seamless
| File | Size | Diamond |
|---|---|---|
| `ground-night.webp` (+`@2x`) | **512 x 256** (5.8 KB; @2x 13 KB) | the cell diamond FILLS the image: top (256,0) right (512,128) bottom (256,256) left (0,128) |
| `ground-day.webp` (+`@2x`) | **512 x 256** (7 KB; @2x 15 KB) | same |

Night: dark paved promenade (6x6 pavers per cell) with a faint warm light seam on the cell edges.
Day: light concrete pavers with a thin lawn border (5 % of the cell on each edge, so two
neighbours make a 10 % lawn strip). The pattern is in cell coordinates and the diamond is
over-drawn by 1 px, so tiles meet without hairlines. Placement for cell (x, y), s = TILE_W/512:
`left = cellTop(x,y).x - 256*s; top = cellTop(x,y).y; width = 512*s; height = 256*s`
(i.e. the same box as a plinth, but 256 tall). To shrink a room to ~88 % of its cell, draw
the ground tile at 100 % and the room/plinth scaled about the cell centre.

## Decor sprite sheet
`decor.webp` (30 KB, room-canvas px) + `decor@2x.webp` (47 KB, every value x2) + `decor.json`:
```
{ "width": 512, "height": ..., "sprites": { "<name>": { "x", "y", "w", "h", "ax", "ay" } } }
```
(ax, ay) = the object's FOOT (the point that touches the ground), relative to the sprite's
top-left. Sprites use the room camera, light and octane look, so draw them at the same
scale as room art (s = TILE_W/512 = 0.5) with the foot on the ground point:
`drawImage(sheet, x, y, w, h, gx - ax*s, gy - ay*s, w*s, h*s)`.
Painter's order: sort by the foot's screen y.
Sprites: `tree-a` (round tree in a square planter), `tree-b` (conifer in a round pot),
`lamp` (day), `lamp-lit` (night, with halo), `bench`, `bollard-lit`, `person-1`, `person-2`
(standing), `person-walk-1` (walking toward screen-left-down), `person-walk-2` (toward
screen-right-up), `flower-bed`.

Regenerate: `blender -b --factory-startup -P art/blender/decor.py` then `node art/decor-sheet.mjs`;
`node art/ground-tiles.mjs` for the ground.
