# F-1 · Living city (`@/features/holo/life`)

```ts
const life = mountLife(map, blocks, { rooms, tier, reducedMotion, viewport, chipRoot, layer: map.layer("life") });
// SSE handler: life.onEvent(evt)   room view: life.setInside(slug | null)   room.placed: life.construct(slug) -> ms
// rooms: life.update(rooms)   governor: life.setTier(t)   unmount: life.dispose()
<CityTicker feed={life.feed} hidden={…} onPick={(slug) => blocks.flyToBrand(slug)} />
```

* **Presence** — a visitor with a room view open beats `POST /api/life/presence {clientId, room, prev}` every 15 s
  (anonymous, ephemeral `life.presence` broadcast over the world bus; never persisted). Every map folds the beats it
  receives over the host's one SSE stream into a table (40 s TTL); `/api/feed` returns the server's table for a fresh map.
  * **Pulse**: buildings with people inside get a teal heartbeat on their edges (1 InstancedMesh of edge-only boxes,
    shared time uniform; static glow on tiers without ambient frames; hidden inside a room view).
  * **Headcount chip** beside the building at mid zoom (DOM, placed per frame from `blocks.screenBox`).
  * **Visitor trail**: someone else walks in -> a comet of light runs along the core-grid streets from the plaza to the
    building (1 InstancedMesh, path + clock in attributes, max 6 at once; none with reduced motion).
* **Construction as spectacle** (`room.placed`): scaffold + a crane rise on the plot (cream line work), the building
  assembles floor by floor (C-2 `construct(slug, {ms, steps})`), sparks fly off the build front, a confetti of light
  bursts over the plot, then the line work folds away (~13 s, built on demand and disposed). The host shows
  "Watch NAME move in" (flies there on press — never forced), every city screen shows NEW NEIGHBOR MOVED IN
  (C-5 `billboards.takeover(slug, ms)`), and "New neighbour moved in" lands after the confetti.
* **City feed ticker**: real events (new neighbours, posts/milestones, launches "in 2h" / LIVE, "3 people in VITAL now",
  vote milestones, tips, guestbook) from `/api/feed` (events table + `room_updates` + launches + presence) and the live
  SSE stream. Click = fly to that building; pauses on hover/focus; reduced motion = static scrollable list.

Draw calls: 0 when idle (every mesh hidden), +1 per active effect (pulse, trails, construction lines + sparks).
Palette: Active teal, Signs gold, Outline cream only. No new npm dependencies.
Probe: `window.__vtLife.{presence, stats, feed, visitor(slug), construct(slug), spectacle(slug), event(evt)}`.
Screens: `node e2e/life-shots.mjs` (real presence beats + simulated spectacle), `node e2e/life-placed.mjs` (waits for a
real approval, e.g. `npm run judge:e2e -- --approve`, and films it).
