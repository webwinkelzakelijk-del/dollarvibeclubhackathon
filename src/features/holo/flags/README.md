# FLAGS · brand flags on the city roofs (`@/features/holo/flags`)

```ts
import { mountFlags } from "@/features/holo/flags";
const flags = mountFlags(map.layer("flags"), { rooms, tier, map, blocks, billboards, viewport, reducedMotion });
// flags.update(rooms) next to blocks.update · flags.hover(slug) next to blocks.hover · flags.setTier(t) · flags.dispose()
```

* **Render**: a slim cream pole with a gold finial on every brand building; the cloth carries the flag colour, the
  owner's transparent logo at ~45 % of the flag height (soft cream / canvas backing disc when contrast is low), an
  optional short banner line, a cream hem and a thin gold trim. Toon shading from the cloth normals; day / night from
  C-10's shared `uDayLight` / `uSunDir` when present; wind side follows C-8's `uCloudWind`.
* **Cloth**: the ~6 nearest visible flags (tier 3-4; 4 on tier 2) run a 16 x 10 Verlet cloth (`cloth.ts`: gravity,
  wind on the normal + drag, gusts, turbulence, structural + shear + bend constraints, column 0 pinned) at a fixed
  30 Hz step with interpolation; positions + normals go to the GPU as one small float texture. Every other flag is a
  vertex-shader wave (amplitude grows from the pole, sag, gusts). Tiers 0-1 and reduced motion: still flags.
* **Memory**: face atlas cells are 320 x 200, 6 per row (34 brands = 1920 x 1200 + mips, ~12 MB; `stats().texMB`).
* **Draw calls**: 2 for all flags (instanced cloth + instanced poles, one atlas for every face). Zero per-frame
  allocations; frames come from the map's ambient loop (no own timers while idle).
* **Never blocks** (Kevin): the pole stands on the back roof corner on the downwind side and the cloth blows sideways
  and away from the camera. On every camera settle `declutter.ts` projects each flag's swept box (pole + cloth at max
  swing) and picks the first candidate (4 corners, then a shorter pole) that touches no rooftop sign, name label,
  billboard screen or other flag; none free: fade to 25 % (small overlap) or hide. A flag fully BEHIND an opaque sign
  plate is covered by it, not covering it. Hidden in room views and near the camera; never pickable (raycast no-op);
  drawn before signs (renderOrder 3).
* **Render on demand**: placement runs INSIDE frames the map draws anyway, on a frame where the camera stands still
  (sub-pixel easing tails count as still) and its pose differs from the last placement (also every ~300 ms during
  the entry reveal), so it shows in that same frame; a timer is only the fallback for a camera that stopped on its
  last frame. No timed re-checks, no settle -> render -> settle loop. Tiers 0-1 / reduced motion: no simulation, wind and fades snap (one frame),
  so idle = 0 fps (`node e2e/flag-idle.mjs`). Sign / label LOD thresholds and label width are read live from C-2's
  label material (`holo-blocks:labels` uSignNear / uMidFar / uPx).
* **Data**: `profile.flag` (`schema.ts`, optional) = `{ color, logo: "brand" | "none" | data URI, text?, backing }`.
  Missing = brand colour + brand logo / initial (all seeded + demo brands). Saving = a new room-version draft
  (`server.ts`), admin approval like every edit; visitors see the last approved flag.
* **Owner**: `/dashboard/flag` (live 3D preview, `preview.ts`), `GET/POST /api/flags` (session or Bearer),
  MCP `get_brand_flag` / `set_brand_flag`. Colours: brief palette as-is, anything else softened (S <= 55 %, L 20-80 %).
* **Checks**: `node e2e/flag-overlap.mjs` (scripted cameras over every room, 0 overlaps), `node e2e/flag-api.mjs`
  (API / MCP / dashboard / approval), `node e2e/flag-shots.mjs` (overview, close-up strip; `TIME=day|night`).
  Probe: `window.__vtFlags.stats() / audit() / look(slug, dist) / pose({x, z, dist, heading})`. `?flags=0` = off.
* No new dependencies. Screens: `docs/holo/flags/`.
