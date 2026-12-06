# C-10 Day & night + sun flares

`mountDayNight(map, { tier, reducedMotion })` (host: `HoloWorld.tsx`, after the clouds) + `<DayNightToggle dn={dn} />`.

- **One clock** (hour 0..24) blends three looks in the brief palette (`looks.ts`): NIGHT (today's look, unchanged),
  DUSK/DAWN (gold low sun, windows switching on), DAY (pale Outline haze, Shadows buildings under a cream sun).
- **Uniforms only** (`map/shaders.ts` shared block): `uDayLight` (day, dusk, window lights, glow gain), `uSunDir`,
  `uSunCol`, `uAmbCol`, `uDayGround`, `uDayBody`, `uFogColor`, `uRoomTint`. Hooks: terrain, roads, filler city
  (lit model + staggered windows), traffic, brand blocks + labels + district names (dark ink by day), billboard
  screens, C-8 cloud colours (set from here), C-3 room toon tint, bloom calm-down by day (engine).
- **Draw calls**: sky (`sky.ts`, 1, all tiers; static gradient on tiers 0-1; stars + moon inside it) and the flare
  pass (`flare.ts`, 1 fullscreen post pass, tiers 2+): sun disc + halo + anamorphic streak + chamfered-octagon ghosts,
  depth-based warm sun haze, god rays (tiers 3-4), dusk grade, moon at night. Occlusion is read in the vertex shader
  from the scene depth (things rising above the filler roofs: brand towers, hub, screens) + the C-8 cloud field.
  Every flare pixel is capped at 0.9 (no white blow-out).
- **Modes** (default NIGHT, the signature look): DAY / DUSK / NIGHT / AUTO (visitor's clock, one gentle step a minute) + CYCLE (24 h in 90 s). GSAP
  tweens of the hour; stored in `localStorage["vt-daynight"]`; `?time=day|dusk|night|auto|cycle|<hour>` overrides.
- **CSS hook**: `html[data-holo-time="day|dusk|night"]` (denser HUD scrims by day).
- **Shots**: `BASE_URL=http://localhost:3310 OUT=dir node e2e/daynight-shots.mjs` (docs/holo/daynight); picking after every mode switch: `node e2e/daynight-pick.mjs`.
- No new dependencies (three's Sky.js / Lensflare, @takram/three-atmosphere and pmndrs GodRays were evaluated and
  not used: off-palette physical skies, draw-call cost, or a composer swap).
