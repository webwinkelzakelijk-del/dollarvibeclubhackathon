# R-2 · Customisation library (`@/features/holo/custom`)

Everything an owner (or their agent) can change inside the walk-in brand space (2.0).

## Data: `BrandSpaceSpec` v1 (`spec.ts`, zod) — stored at `profile.space.room`
It rides the existing space working copy -> draft -> admin approval flow (`src/features/space/server/space.ts`):
visitors always see the last APPROVED version. Rooms without a spec render `effectiveSpec(slug, profile)`
(hand-tuned seeds for the 10 brief brands, else a preset picked from the category).

| field | values |
|---|---|
| `size` | `s` 12x10, `m` 16x12, `l` 20x16 cells (1 cell = 1 unit), height 5/5/6 |
| `theme` | 12 palette-safe themes (`themes.ts`), + `accent` (#hex, default brand.primary, toned into the night palette) |
| `walls` / `floor` / `ceiling` | `{ style: plain|panels|tiles|wood|terrazzo|concrete|carpet|grid, tint: neutral|brand|accent|gold|teal|cream|dark, amount 0..1, scale 0.5..3 }` |
| `lighting` | `{ preset: studio|warm-lounge|neon-night|gallery|daylight, strips: teal|gold|cream|brand|off, level 0.5..1.3 }` |
| `signage[]` (≤3) | `{ at: lobby|roof|entrance, kind: logo|text, text?, logoMedia?, style: gold|neon|cream|brand }` |
| `items[]` (≤120) | `{ id, kind (62 kinds, catalog.ts), variant 0..3, x, z (grid cell of the footprint corner), r (quarter turns, 0 = faces the entrance), tint, media? }` |
| `items[].media` | `{ kind: image|video|link|product|download, src? (sm_ media id / YouTube URL), title?, body?, price?, url? (https or a same-origin /path) }` (≤13 per space) |
| `zones[]` (≤8) | `{ id, kind: lobby|lounge|stage|work|meeting|shop|play|gallery|bar|downloads, label?, x, z, w, d }` named floor areas (R-3 meeting spots / audio areas) |
| `template` | the industry template it started from (agency, creator, saas, cafe, gallery, game, shop, fintech) |
| `ambience` | `{ particles: none|dust|fireflies|sparkles|snow|bubbles|confetti, density 0..1, music: C-7 bed id (none|room|city|home) }` |
| `name`, `welcome`, `door` | room name (≤40), welcome message (≤160), door policy default `open|ring|locked` (R-3) |

## Space frame
Floor x in [-w/2, w/2], z in [-d/2, d/2], y up. Back (lobby) wall at z = -d/2, entrance wall at z = +d/2 with a
2.4 x 3 doorway centred at x = 0. Grid cell (i, j) covers x in [-w/2+i, -w/2+i+1], z in [-d/2+j, ...].

## Rendering hook (R-1)
```ts
import { buildBrandSpace, effectiveSpec } from "@/features/holo/custom";
const space = buildBrandSpace(effectiveSpec(room.slug, room.profile), {
  name: room.profile.name, brand: room.profile.brand?.primary, brandAccent: room.profile.brand?.accent,
  logo: room.profile.brand?.logo, tier, onDirty: requestRender, ceiling: true,
  downloads,                     // F-4: [{ title, url }] for Downloads shelves (optional)
});
scene.add(space.group);          // scale / place it as you like (1 unit = 1 cell)
space.tick(t);                   // each rendered frame: writes the shared uTime uniform only
space.pick(raycaster.ray);       // { id, kind, media, point } — click screens / posters / plinths
space.mediaSlots();              // world centres of every media slot (DOM overlays, video modals)
space.zones();                   // named zones as Box3 (meeting spots, audio areas)
space.spawn / space.door;        // where to stand when stepping in; the doorway
space.setSpec(next);             // live editing: uniforms for look, rebuilds only changed buffers
space.setCeiling(false);         // third-person / top-down
space.dispose();
```
Draw calls: shell 1 + items 1 + glow 1 + edges 1 + signs/media atlas 1 + particles 0..1 = **≤ 6** regardless of item
count (all parts merged; one canvas atlas for every sign and media slot). Zero per-frame allocations.

## Industry templates (Kevin #15)
`PRESETS` in `presets.ts`: Agency, Creator studio, SaaS HQ, Cafe, Gallery, Game studio, Shop, Fintech. Each is a full spec
(theme, surfaces, lighting, zones, props, signage, ambience) built in the brand's colours with the brand's own CTA /
featured work on its screens. Apply: `buildPreset(id, brandCtxOf(slug, profile))`, `POST /api/space/room {action:"preset"}`,
MCP `apply_room_preset`. Seeds for the 10 brief brands: `SEEDS` (template + tweaks); every other room gets a template by category.

## F-4 downloads + links
Items `downloads` (Downloads shelf; without its own media it lists `opts.downloads` = the room's files), `link-portal`
(link object), `brochure-stand` (one file); media kind `download` on any media item. `pick(ray)` returns
`{ id, kind, media }`, so a click on kind `downloads` opens F-4's downloads panel.

## Editor / API / MCP
- Editor: `/dashboard/space/room` (live preview, library with search, drag to place, rotate/delete, undo/redo, presets).
- REST: `GET/PUT /api/space/room` (session or `Authorization: Bearer vt_live_...`), `POST /api/space/room` `{action}`.
- MCP: `get_brand_space`, `set_brand_space`, `add_room_item`, `update_room_item`, `remove_room_item`, `apply_room_preset`, `list_room_items`.

## Dev + screens
`/dev/brand-space?slug=<slug>&view=overview|top|inside[&preset=<template>]` renders any live room's effective spec.
`BASE_URL=http://localhost:3402 node e2e/room-custom-shots.mjs` — example rooms, the editor journey (drag, look, template,
submit, phone) and the agent path (REST GET/PUT + invalid spec, MCP tools/list, add_room_item, apply_room_preset).
Screens: `docs/holo/custom/`.
