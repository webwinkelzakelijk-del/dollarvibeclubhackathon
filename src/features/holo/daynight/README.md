# D-1 Day & night: maquette by day, neon by night

`mountDayNight(map, { tier, reducedMotion })` (host: `HoloWorld.tsx`, after the clouds) + `<DayNightToggle dn={dn} />`.

- **NIGHT** (default): today's neon city, unchanged (`uTerm.z = SWEEP_NIGHT`: every day branch is skipped).
- **DAY**: a white architect's maquette on a cream base (Outline), fine Canvas ink edges, baked ground AO (`ao.ts`,
  all tiers) and one soft sun shadow map (`shadow.ts`, tiers 2+, rendered only when the sun turns > 2 deg or the
  casters change). Only brand buildings carry colour (brand stripe, gold signs, warm windows); labels invert to ink
  on a cream tag; billboards read as printed paper; C-8 clouds turn white.
- **Time of day** = shadow direction / length + light colour only (`looks.ts`). No sun disc, no flare, no god rays.
- **Sweep**: one world-space terminator (`uTerm`, `glsl.ts`) crosses the band of the slab the camera sees; behind it
  buildings flip one by one (per-building jitter), windows switch on, traffic + billboards power up, labels invert.
  DAY / NIGHT taps play it in ~3.2 s; dusk 18:45-19:45 and dawn 06:00-07:00 in AUTO / the scrubber.
- **Controls**: DAY / NIGHT / AUTO (visitor's clock) on the right edge; a 24 h scrubber under the minimap.
  Stored in `localStorage["vt-daynight2"]`; `?time=day|night|auto|cycle|<hour>` overrides.
- **CSS hook**: `html[data-holo-time="day|night"]`.
- **Draw calls**: sky 1 (all tiers); the shadow pass only on frames it re-renders.
- **Shots**: `BASE_URL=http://localhost:3501 OUT=docs/holo/daynight2 node e2e/daynight2-shots.mjs`; picking per mode:
  `BASE_URL=... node e2e/daynight-pick.mjs`.
