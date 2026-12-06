# F-2 · Seasons (`@/features/holo/season`)

One site setting, `season` (`none` | `christmas`), switches a seasonal theme on the whole site: the HOLO world, the
HUD, the menu, panels and content pages. `none` is the normal site with no seasonal trace.

## Data + live switch
* Stored server-side: `site_settings` (lane migration `season-0001_site_settings`, typings `src/db/schema-season.ts`).
* `GET /api/season` (public) · `POST /api/season { season }` (admin) · `GET /api/world` also returns `season`.
* Admin: **/admin → Season** (turn on / off, or *Preview here* in this tab only, nothing saved).
* A change is emitted as the world event `site.season` (persisted, replayable) on the ONE SSE stream; every open world
  calls `applySeason()` and switches without a reload (measured 90 ms on, 156 ms off between two browser contexts).

## The one switch
* `<html class="season-christmas" data-season="christmas">`: the root layout renders it per request; prerendered
  pages get it from `SeasonSync` (`/api/season`). `state.ts` toggles it live and notifies listeners.
* Every seasonal CSS rule hangs off that class (`season.css`); every seasonal shader term reads ONE uniform set
  (`uniforms.ts`: `uSnow`, `uSnowCol`), which the world layer eases 0 ↔ 1.

## World (`world.ts`, loaded only when a season is on)
| Piece | How | Draws |
|---|---|---|
| Snow | `Points`, two world-anchored boxes half an octave apart, crossfaded with zoom (no jump), wraps round the focus; tiers 2+ only (2.6k / 5.2k / 8k flakes), hidden in a room view | 1 |
| String lights, tree lights, gold star, sign wreaths + garlands | ONE `Points` (kind per point: street string, sign decoration that turns with the rooftop sign, spinning tree light, star sprite) | 1 |
| Christmas tree | stacked teal / gold rings + cream ribs on the Tribe Center roof, rings spin alternately, a scan climbs it | 1 |
| Snow caps | `seasonSnowCap()` at the end of the city-filler and brand-block shaders (soft drifts + a crust on the roof edge, kept under the bloom threshold) | 0 |
| Greetings | C-5 billboards `setGreeting()`: SEASON'S GREETINGS cards, HAPPY HOLIDAYS plaza banners | 0 |

On: +3 draw calls (high), +2 (low, no snow). Off: the layer is invisible (0 draws) and `uSnow = 0` (the shader term
early-outs). All motion comes from the map's time uniform on its capped ambient frames (render on demand); positions
are built once (wreaths again when the rooms change); no per-frame allocations.

## UI (`season.css`)
Pixel santa hat on the arch mark (HUD, menu, site header), gold ribbon + bow under the wordmark, twinkling snow on
the HUD frame edges (opacity-only), menu line "Happy holidays from the Tribe", "Season's greetings" over the how-to,
a light string under the site header, gold ribbon + red bow on the profile panel / drawers, faint snow on pages.
CRT boot: `SEASON'S GREETINGS ......... ON`. Sting: a bell arpeggio on the HOLO chime when the season switches on
(silent while sound is off). Palette: brief five + gold + a touch of red (`#D2504A`), season only.

## Hooks in other lanes (small, additive)
`HoloWorld.tsx` (attach, SSE, governor, rooms update, dispose) · `map/city.ts` + `blocks/shaders.ts` + `blocks/index.ts`
(snow-cap term + uniforms) · `billboards/index.ts` (`setGreeting`) · `ui/boot/index.tsx` (boot line) ·
`app/layout.tsx` · `app/admin/page.tsx` · `api/world`.

## Probes + shots
`window.__vtSeason.set("christmas" | "none")` previews locally; `window.__vtSeasonWorld.stats() / fly(x, z, dist, tilt)`.
`BASE_URL=http://localhost:3503 OUT=docs/holo/season node e2e/season-shots.mjs` (two-context live toggle + screenshots).
No new dependencies.
