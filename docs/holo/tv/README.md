# H-TV: home TV into the map + film grain

Frames from `e2e/tv-shots.mjs` on a production build (1440x900 desktop at tier 4, 390x844 phone).

- `desk-home-tv.jpg`: the home. The TV's screen is the live map, far above C-8's clouds.
- `desk-home-tv-100.jpg`: the TV at 100 %.
- `desk-dive-strip.jpg`: the dive at progress 0.20 / 0.45 / 0.65 / 0.82 / 0.95, then the handover. The last TV
  frame and the first map frame are the same image.
- `desk-above-clouds.jpg`, `desk-descend-strip.jpg`: the map starts above the clouds, then you wheel down through them
  (map controls: wheel up zooms in).
- `grain-home-100.png` (CSS grain over the DOM) and `grain-map-100.png` (GL grain in the map's output pass), both 100 % crops.
- `phone-strip.jpg`: home, dive at 0.40 / 0.75 / 0.92, then after tapping ENTER.

How it works: `src/features/holo/ui/home/tv.ts` (TV + presenter), `src/features/holo/grain/` (grain), plus the engine
hooks `setPresenter` / `setGrain` / `aimCamera` in `src/features/holo/map/engine.ts`.
