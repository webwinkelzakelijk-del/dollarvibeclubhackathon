# C-5 · Billboards + reflective streets (`@/features/holo/billboards`)

```ts
import { mountBillboards } from "@/features/holo/billboards";
const bb = mountBillboards(map.layer("billboards"), { rooms, tier, map, blocks, reducedMotion, onOpenUrl });
// click (no drag), after the mainframe check:  if (bb.click(ndcX, ndcY)) return;   then blocks.pick …
// pointermove: const h = bb.pick(x, y); bb.hover(h); cursor = h?.action ? "pointer" : ""
// bb.update(rooms) next to blocks.update · bb.setTier(t) in the governor · bb.dispose() on unmount
```

* **Where** (`layout.ts`, agreed with C-2): a screen on the upper south facade of every brand building (from
  `blocks.info`), 3 landmark screens just north of the brand cluster (the home-view backdrop), 4 vertical banners
  at the Tribe Center plaza corners, ~22 screens on poles along the core axes and the boulevard ring. Pole screens
  start at 25 m (fillers stay under 21 m) and never stand in C-2's clear zone (cells within 1 of a room, the plaza ring).
* **Content** (`atlas.ts`): ONE 2048² canvas: brand (logo, name, tagline), metric ("305K YouTube subscribers"),
  launch countdown (digits drawn by the shader from a digit strip: no redraw per second), "New neighbor moved in",
  sponsor ads (`/api/launches/sponsors`), "Advertise here" ($49/day, simulated), city cards, banners, frame tags
  (LIVE / AD / NEW / LAUNCH / HOT …) and mono labels. Redrawn only when rooms / sponsors / launches / logos change.
* **Screens** (`shaders.ts`): the card cycles every 6.5-10 s on the GPU (map time uniform), glitch-slice switch with
  RGB fringe, scanlines (faded where they would alias), rolling bar, rare glitch, brightness capped per channel
  (no white blow-out); far away screens dim to their accent colour. Palette only: Canvas, Outline, Signs gold,
  Active teal, Shadows + the brand's own colour as an accent.
* **Frames**: cream neon edges with chamfered corners, tick marks, accent corner brackets, tag plate, label, poles.
* **Wet streets** (`reflection.ts`): tier 3+ three's `Reflector` (MIT, three/examples) renders only layer 7
  (billboard screens + frames, `holo-blocks:buildings`) at half width x half height, mipmapped; an additive plane
  with puddle noise, ripples, mip blur, fresnel and a 0.32 cap. Tier 2: the screens + frames drawn a second time
  mirrored under the ground (depth snapped onto the ground point, faded). Tier 0-1: none.
* **Click**: brand card -> `blocks.flyToBrand(slug)`; a brand's own facade screen returns false so the host's block
  pick enters that building; sponsor ad -> the sponsor's store (`profile.cta.url`, new tab); Advertise here / Open a
  room -> `/pricing`.

Draw calls (measured): low 2 · medium 4 · high/ultra 6. `node scripts/perf/measure.mjs --world holo`: HOLO GATE PASS.
Probe: `window.__vtBillboards.stats() / slots() / look(i, distance) / pickAt(x, y)`. Screenshots: `docs/holo/billboards/`.
No new npm dependencies.
