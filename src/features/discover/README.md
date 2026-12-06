# F-3 · Discovery + return loops (`@/features/discover`)

Kevin #6 guided city tour · #9 follow + alerts · #10 Tribe Charts · #15 template entry points.
DOM only on the map (zero extra draw calls), no new npm dependencies.

## Host wiring (src/components/world/holo/HoloWorld.tsx, 3 small hooks)

```tsx
// 1. lazy, after the engine is up
const DiscoverLayer = lazy(() => import("@/features/discover/client/DiscoverLayer").then((m) => ({ default: m.DiscoverLayer })));
<DiscoverLayer host={{ rooms, map, blocks, active: entry === "map" && ready, roomView, profileOpen, viewer, enterRoom, setHover, tourNonce }} />
// 2. in the ONE EventSource listener: re-dispatch every world event for DOM layers
window.dispatchEvent(new CustomEvent("vt:world", { detail: evt }));
// 3. how-to: <HowTo onEnter={howtoDone} onTour={() => { howtoDone(); setTourNonce((n) => n + 1); }} />
```

## #6 Guided city tour (`client/Tour.tsx`)
* Entry points: how-to screen "Take the tour · START HERE" (first visit), the dock's TOUR button (gold "Start here" tag
  until the first tour), `/?tour=1` deep link (`?tour=full` adds two featured DEMO brands).
* Route: Tribe Center intro (home framing) -> the brief's ten brands (`brands.ts` order) -> "Your room could be next".
  Flights go through `map.camera3` (expo-eased, H-2's RGB kinetic pulse on every hop); the ground target is shifted so
  the building sits beside the caption card (desktop: left of it, phone: above the sheet).
* Card: name, category · country, owner, WHAT THEY DO (tagline), WHY VISIT (facts from the seed profiles only),
  OPEN ROOM (suspends the tour; the card returns paused when the room closes), FOLLOW, ◂ / NEXT, autoplay bar
  (9 s+, paused on hover / any drag or wheel on the map), narration (Web Speech API, off by default, remembered),
  End ✕ / Esc, ← → keys.

## #9 Follow + alerts (`client/DiscoverLayer.tsx`, `alerts.ts`, `FollowMarkers.tsx`, `Bell.tsx`, `server/reminders.ts`)
* Follow state = Lane G's (`/api/launches/rooms/<slug>/follow` + the launches inbox store): the profile's Follow,
  the tour card, the charts and the bell agree.
* Alerts for followed brands: **"NAME goes live in N min"** (`launch.reminder`), **"NAME opened their room (live now)"**
  (`launch.live`), **"NAME posted an update"** (`launch.update_posted`), "NAME announced a launch", "NAME refreshed
  their room". Each = toast with an action (enter the room) + bell inbox (localStorage, deduped forever per key) + the
  building's pin blinks + optional desktop notification (permission asked from the bell, only while the tab is hidden).
* Server: no cron on scale-to-zero, so every open map that follows something pings `GET /api/discover/alerts` once a
  minute; that runs `tickLaunchAlerts()` (throttled 10 s per instance) which emits `launch.reminder` 10 min before
  and `launch.live` at the start, once per launch (deduped against the persisted `events` table). Clients also check
  launch times locally every 30 s (fallback when nobody ticked).
* Pins: a cream diamond with a teal core over every followed building (DOM, positioned from `blocks.labelAnchor` on
  the map's camera feed); blink gold on an alert, pulse teal while the brand's launch is live.

## #10 Tribe Charts (`server/charts.ts`, `GET /api/discover/charts`, `client/Charts.tsx`, `client/charts-data.ts`)
* Boards: **Most votes** (net votes cast in the last 7 days; all-time fallback while nobody voted), **Fastest growing**
  (visitors this week vs last week), **Most visited** (distinct browsers, 7 days), **Newest**.
* Two grouped SQL queries over indexed tables, cached 60 s per flag. `?demo=0` (or env `VT_CHARTS_DEMO=0`) leaves out
  the fictional DEMO brands (seeded rooms outside the brief's ten; C-9's `isDemo`) and the synthetic `is_demo` analytics.
* Room views now record an analytics `enter` hit (feeds the visit boards).
* Big screens: the Tribe Center landmark screen (C-5 billboards, the "HOT" landmark) cycles one card per board:
  leader's name big, "#1 MOST VOTES · +3", #2 and #3 below; click = fly to the leader. Same atlas, no extra draw
  calls; redrawn only when the standings change. API for other screens: `subscribeCharts(cb)` from
  `@/features/discover/client/charts-data` (non-React, refreshes every 60 s while subscribed).

## #15 Room templates per industry (`client/TemplatePicker.tsx`)
* Owner console overview: "Furnish your walk-in space in one click": R-2's 8 templates, the one for the brand's
  category marked SUGGESTED, Apply = `POST /api/space/room {action:"preset"}` (working copy; visitors keep the approved
  space), then Review in 3D (`/dashboard/space/room`) or Submit for review. Shown only when R-2's editor route exists.

## Checks
`BASE_URL=http://localhost:3504 node e2e/discover-shots.mjs` (PART=1,2,4): how-to tour button, tour stops, Open room
from the card + return, Esc, follow pins, reminder + update toasts, bell badge, charts, phone 390 px.
`node e2e/templates-shots.mjs` (needs R-2 merged): template section, suggestion, apply, desktop + phone.
