# Perf harness (T-8)

Measures the mall route on a PRODUCTION build (dev mode numbers are meaningless):

```sh
npm run build && npx next start -p 3145          # in one terminal
node scripts/perf/measure.mjs                     # all scenarios (~5 min)
node scripts/perf/measure.mjs --only desktop-high,desktop-low-4x --verbose   # quick gate check
```

Options: `--base <url>` (default http://localhost:3145), `--out file.json`, `--label txt`, `--shots dir`,
`--view inside|outside` (outside = first-visit arrival at the dome entrance), `--files` (largest downloads),
`--verbose` (draw calls per top-level scene group), `--headed`.

Needs `npm --prefix e2e install` once (Playwright) and Google Chrome (hardware GPU via ANGLE/D3D11).

## Budget (Kevin's render rules; the merge gate)

| metric | budget |
|---|---|
| draw calls | < 120 high, < 80 low (whole frame, incl. the city around the dome) |
| fps | 60 at low with 4x CPU throttle (1440x900); 60 at high on a mid laptop |
| first contentful paint | < 1 s |
| first 3D frame | < 1.5 s desktop, < 2.5 s phone |
| JS for the mall route | < 400 KB gz |
| idleFps | ~0 (render on demand: nothing animates = no frames) |

Columns: `calls`/`tris` = one frame of the default (inside) view; `fps`/`p95` = loop forced on for 3 s;
`cpuFrame` = CPU ms inside render(); `gpuMB` = geometry + textures (with mips) + framebuffer + shadow map
estimate; `jsInitialKB` = JS until the load event, `jsTotalKB` = all JS until the detailed mall settled.

## Holo world (`--world holo`)

```sh
npm run build && npx next start -p 3145
node scripts/perf/measure.mjs --world holo --only desktop-high,desktop-low-4x,phone-low-4x   # prints HOLO GATE: PASS/FAIL (exit 1 on fail)
node scripts/perf/measure.mjs --world holo --slug vestige                                    # the /p/<slug> deep link
```

Loads `/?world=holo&quality=<q>` as a returning visitor (short boot, no how-to), waits for the map's
`holo:revealed` performance mark (entry tile reveal done), then measures as above. `first3d` = the map's
`holo:first-frame` mark. Gate: draw calls < 80 high / < 50 low, fps >= 55 at desktop-low-4x, no page errors.
idleFps is ~30 on medium+ (ambient road sweeps + water, capped) and 0 on low / potato.
