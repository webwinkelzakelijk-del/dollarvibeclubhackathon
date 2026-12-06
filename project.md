# Vibe Tribe — project status & handover (5 Dec 2026, ~21:40)

Everything you need to continue in the terminal. Hackathon: DollarVibeClub solo buildathon "Vibe Tribe" (brief: `C:\Users\Kevin\Downloads\Vibe Tribe - Challenge Brief (3).pdf`).

## Deadlines
- **Submission: 00:15 on 6 Dec 2026.**
- breezedeploy: **new deploys locked from 02:30 on 6 Dec**; apps stop 12 Dec 23:59.
- Recommended: code freeze 23:15, final deploy by 23:30, final judge test by 23:50.

## Live
- **https://vibetribe.apps.breezedeploy.dev** = `main` @ `0c6b21d` (terrace-integration d3157ba: escalators, animated signs, construction + vote growth, mall life, perf round). Deployed ~21:55.
- Last live judge test: **21 passed, 0 failed, 2 skipped** (the 2 approve steps are skipped on purpose on public URLs).
- Judge/admin logins: `admin`, `tommy`, `judge1`..`judge5`, password `vibetribe-demo` (or `SEED_PASSWORD`).

## Commands
```bash
cd C:\Users\Kevin\dollarvibeclubhackathon
npm install
npx next build                                   # must be green
bash scripts/deploy.sh --head                    # deploy HEAD to breezedeploy (~3 min, smoke test included)
npm run judge:e2e -- --base https://vibetribe.apps.breezedeploy.dev   # the brief's judge flow (all 4 gates + share link)
node scripts/perf/measure.mjs --base http://localhost:PORT --only desktop-high,desktop-low-4x   # perf (draw calls, fps, textures, JS)
# local prod preview: rm -rf .data && PORT=3990 npx next start -H 0.0.0.0 -p 3990   (PGlite DB auto-migrates + seeds)
```
URL flags: `?engine=2d|3d` · `?layout=grid` (old city) · `?arrival=0|1` (skip/force the entrance) · `?time=day|night` · `/p/<slug>` share link.

## What the product is now
A premium **business metaverse**: the **Terrace Mall** inside a glass dome (Las Vegas Sphere LED skin outside), surrounded by a 360° city. Every brand has its own storefront; the brief's flows are all intact (MCP / API key / PDF / PNG → private draft → admin approval → live construction in the mall; mainframe → profile; `/p/<slug>`; votes grow the store).

Done and live (on main):
- The four judged gates (MCP + OAuth, API key, PDF brief, transparent PNG upload), admin approval queue, simulated $10 membership, README, judge accounts, 10 seeded brands.
- Terrace mall (levels stepping up/back, shop streets on the back walls, closed store tops, Tribe Center plaza with fountain), glass dome, massive golden entrance with LED logo + trailer screen + arrival flow (outside → Enter → inside), store fly-in (click store → eye-level store view → door/Enter → inside → mainframe → profile), ads everywhere (LED fascia banners, media wall, atrium banners, totems, column wraps; bookable via `/admin/sponsors`), realistic CC0 PBR materials + lighting, toned-down glow, room kits, brand import, space editor, showcase, connect, launches, community, discovery, share, security review.

## FINAL STATUS from the agents (21:45) — read this first
- **`terrace-integration` @ `d3157ba` is GREEN and READY TO DEPLOY** (integrator T-6): everything through escalators, perf (batchStatic off the storefront layer), life, animated signs d9e6c9a, construction 597c0ea. Checks: build green, e2e share-link + arrival 6/6 without console errors, all overlap checks 0. Perf (68e9832): high 111 draw calls / 143 fps, low 85 calls (5 over budget), low 4x CPU 32.8 fps.
  → To go live: `git checkout main && git merge --no-ff origin/terrace-integration && npx next build && git push origin main && bash scripts/deploy.sh --head && npm run judge:e2e -- --base https://vibetribe.apps.breezedeploy.dev`
- **`terrace-integration-next` @ `52ac61a`**: Sphere LED skin + level-growth remount, built but not gated (not checked). Not merged yet: `terrace-world` e77da0a (city, weather, blimps, Sphere) and the fixes for the nose-up blimp and the Sphere invisible by day (not started).
- **`terrace-perf` @ `9d54820`** (T-8): baked shadow map, ambient animation capped at 30 fps, stars in 3 groups, **5 device tiers + FPS governor + DPR cap per tier**, one storefront batcher. Result: high 410→89 draw calls, low 268→68, low 4x CPU 34→**65 fps**, textures 131→110 MB. e2e 8/8. Open: KTX2 WIP (33 .ktx2 files + loader committed, but the shell doesn't call `setKtx2Renderer` yet and the basis transcoder is missing from `public/basis/r181/`, so WebP still loads); JS 540–588 KB gz (target 400); high at 4x CPU ~43 fps; T-2's `SignMotion` calls `requestRender` instead of `setAnimating`, so it bypasses the ambient cap. **Not yet in terrace-integration d3157ba: merge it.**
- **`terrace-mall` @ `42a2d1b`** (T-1): layout, fly-in/door/inside, escalators, construction + vote growth on wall-clock time, T-9 merge + WeatherPicker in the tools rail (WIP, not visually checked). Open: smaller top level, push-in via `door.anchor()`, optional panoramic lift.
- **`terrace-shops` @ `d9e6c9a`** (T-2): 10 dressed brand stores + closed units, door API, animated signs + window screens, ~14 draw calls, art atlas 1024. Open: distance culling of interiors, InstancedMesh per prop type.

## NOT yet on main (ready on branches; merge these next)
| Branch | Head | Contents | Status |
|---|---|---|---|
| `terrace-mall` | 597c0ea | escalators (animated, inside), live construction in the mall, vote growth (wall-clock timed), camera-outside-React fix | green, e2e 4/4 |
| `terrace-shops` | d9e6c9a | animated ad-board signs + window screens, all stores merged (~14 draw calls), room-art atlas 1024 | green |
| `terrace-perf` | 8c3832a | perf harness + round 1 (static batcher, baked sun shadow) — **must skip the storefront layer** in `batchStatic` (T-2 already merges it) | check |
| `terrace-life` | c6afcd3 | 8 shader animations (motes, drones, mobiles, turntables, ripples, light chase, split-flap board, LED rain) | green |
| `terrace-world` | e77da0a | 360° city, sky, 6 weather states + live weather (Open-Meteo, attribution in LICENSES.md), 3 ad blimps, Sphere LED skin | green |
| `terrace-integration` | 13fdce4 (remote) | the integrator's branch; T-6 had a local merge (52ac61a) of world + entrance work (ENTER plaque/button on the doors, entrance blur, details) — **check whether it was pushed** | — |

Suggested merge order onto a new branch from `main`: terrace-integration (latest) → terrace-mall → terrace-shops → terrace-perf → terrace-life → terrace-world. Resolve conflicts (mostly `src/features/city3d/mall-extras.ts`, `index.ts`, `src/components/world/engine3d/shell.ts`, `World.tsx`: keep both sides), then: build, `judge:e2e` (locally with `--approve`), `npx tsx src/features/terrace/ads/overlap-check.ts`, `npx tsx scripts/terrace-overlap.ts`, `npx tsx src/features/terrace/plaza/check.ts`, `measure.mjs`. Then merge to main + deploy + live judge test.

## Open issues / next steps (priority)
1. Merge the branches above and deploy (see order). Verify on phone (390 px) and in 2D fallback.
2. `batchStatic` (terrace-perf) must skip `vt-city/storefronts` (double geometry + broken door picking otherwise).
3. Small fixes: one blimp flies nose-up (should be level); Sphere LED skin invisible by day (should be dimmer, not gone); place `<WeatherPicker/>` (`@/features/terrace/world/WeatherPicker`) in the tools rail.
4. Perf targets (T-8 plan): 60 fps on low at 4x CPU, ambient frame cap (life effects keep the loop running on medium/high), 5-tier device detection + FPS governor with hysteresis, KTX2 textures (texture memory ~131 MB), JS < 400 KB gz (now ~560). Numbers so far: high ~100 draw calls / ~135 fps; low 4x CPU ~66 calls / ~65 fps (terrace-shops build).
5. Update `docs/DEMO.md` for the mall flow (entrance → Enter → fly-in → door → mainframe → profile; admin approve → live construction; votes → growth).
6. Trailer: drop the file at `public/media/trailer.mp4` (or set `NEXT_PUBLIC_TRAILER_URL`); entrance screen and Sphere pick it up.
7. Top level of the mall is mostly closed units (one brand): optionally cap level 2 at used slots + 2.

## Rules Kevin set (keep following)
- Kevin is the CEO: no merges/deploys without his go (he said "deploy when merged" for the current round).
- Look: realistic, clean 3D like the first 3D city; not pixel art; brand-neutral premium business district; no people (`NEXT_PUBLIC_SHOW_PEOPLE`), no cars/flying vehicles (`NEXT_PUBLIC_SHOW_TRAFFIC`); boats + train OK; nothing may cover a storefront.
- Assets: code (three.js), Blender via the script pipeline, CC0 (Kenney, Poly Haven, ambientCG) recorded in `public/city3d/LICENSES.md`. **No** Roblox, Creatorize, AI images, or code copied from third-party bundles (ownership goes to DollarVibeClub).
- Render rules: batch draw calls (merge per material, InstancedMesh), baked lighting (no real-time shadows on static objects), frustum culling + LOD, zero per-frame allocations / pooling, compressed glb, textures ≤ 1024/512 + WebP/KTX2, render on demand, camera outside React, clamped dt + exponential easing, device tiers + FPS governor, lazy loading.

## Key files
- Contracts: `CONTRACTS.md`, `src/lib/terraces.ts` (mall layout), `src/lib/city3d.ts` (3D camera/kit), `src/extensions/types.ts` (plugin slots), `src/lib/profile.ts` (profile/brand/building/space schemas).
- Mall: `src/features/city3d/**` (structure, `mall-extras.ts` mounts ads/entrance/plaza/life/world), `src/features/terrace/{shops,ads,dome,plaza,materials,life,world,perf}/**`, host `src/components/world/**` (+ `engine3d/shell.ts`).
- Ops: `scripts/deploy.sh`, `scripts/judge-e2e.ts`, `scripts/perf/measure.mjs`, `e2e/*.spec.mjs`.
- Orca coordination notes (scratchpad): `C:\Users\Kevin\AppData\Local\Temp\claude\42ff6d1bfd5615cb\d56e2878-de2a-40f8-8333-19dc969de015\scratchpad\CEO-BACKLOG.md`, `specs\dispatches.md`, `specs\*.md` (all briefs).
- Screenshots: `C:\Users\Kevin\vibe-tribe-concepts\` (integration1/2, terrace*, screens3d*), `C:\Users\Kevin\orca\workspaces\dollarvibeclubhackathon\terrace-*-shots\`.

## Agents
All Orca workers were told to commit, push and stop (FINAL STOP). Worktrees live in `C:\Users\Kevin\orca\workspaces\dollarvibeclubhackathon\` (terrace-mall = T-1 in `lane-j`, terrace-shops = T-2 in `lane-n`, integration = T-6 in `terrace-ads`, perf = T-8 in `terrace-perf`). No coordinator heartbeat is running.

## HOLO REBUILD (started 22:00, 5 Dec) — Kevin: full rebuild in the Hubtown-map style, +12 h for the hackathon
- Base branch `holo` (= main 0c6b21d). Shared contract: scratchpad specs/holo-common.md. Lanes (Orca run run_fea5f4d47974): H-1 holo-ui (tokens, HUD kit, CRT boot loader like shader.se), H-2 holo-map (three.js map engine), H-3 holo-blocks (brand blocks, room view), H-4 holo-pages (content pages, Lenis + GSAP), H-5 holo-integration (integrator, world host, QA, perf).
- Tooling: three.js, GSAP (ScrollTrigger, SplitText), Lenis, Draco/meshopt, OFL fonts, WebAudio. No code/assets/fonts/logos copied from hubtown.co.in or shader.se.
- Live stays main 0c6b21d until holo-integration is judge-green. Deadlines moved +12 h (Kevin confirmed): submission ~12:15 and deploy lock ~14:30 on 6 Dec.
- LIVE (~23:40, 5 Dec): main b22c3e9 = holo-integration 33182cd. HOLO is the default world (?world=classic keeps the mall). Local judge 23/23 on a fresh DB; live judge 21/0/2 (approve steps skipped on public URL). Screens: C:\Users\Kevin\vibe-tribe-concepts\holo\live\.

## CITY round (started ~23:50, 5 Dec) — base branch `city` (= live main b22c3e9)
Brief palette everywhere (Canvas #10151D, Outline #F4F1E9, Signs #F2C06B, Active screens #72C6BD, Shadows #566675); unique CRT intro that plots the district map and match-cuts into 3D; Lusion-inspired city (filler buildings, traffic particles, floating slab, ring cursor) with clear ownership (gold rooftop signs, owner hover card, category districts, search); real room transition (building opens, camera dives in to the brief's iso angle). Lanes: C-1 city-palette, C-2 city-world, C-3 city-room, C-4 city-integration. Open-source libs allowed if MIT/Apache/BSD/ISC/zlib/CC0/OFL (recorded in LICENSES.md).

## Overnight plan (Kevin approved ~02:10, 6 Dec)
Lanes: C-2 city-world, C-4 city-integration (gates: live-like judge, --approve judge, brand sweep, perf; deploy only when all green), R-1 room-space (walk-in brand space), R-2 room-custom (customisation library + industry templates), R-3 room-live (chat/voice/video/screen share, lock/ring/doorbell), D-1 daynight2 (maquette by day, neon by night; flare removed), F-1 city-life (activity, construction show, ticker), F-2 seasons (Christmas + admin toggle), F-3 discover (tour, follow alerts, leaderboards), F-4 agents-live (live agent build, MCP/API tools, owner links + downloads). Live stays main b22c3e9 until a fully green round is deployed.

- LIVE ~04:05, 6 Dec: main 7ef6a59 = city-integration a883622 (palette, CRT plot intro, home screen, city + ownership, 3D toon rooms, billboards, clouds, audio, 24 DEMO brands, profile extensions, day/night with NIGHT default, flare off). Live judge 21/0/2.

- H-TV DONE (~05:00): origin/home-tv 71f417a (TV home transition + film grain), judge 23/23, perf PASS; C-4 merges next round.
- LIVE ~05:15, 6 Dec: main = city-integration 00bf022 (+ double-click zoom, room customisation editor + 62 items + 8 templates, realtime brand space with chat/voice/video/screen share/doorbell/lock, guided tour, follow alerts, Tribe Charts; brand flags behind ?flags=1). Live judge 21/0/2.
- LIVE ~05:35, 6 Dec: main = city-integration c2b2e48 (+ TV-into-the-map home, film grain, seasons). Season set to CHRISTMAS in production via /admin (POST /api/season {season:'none'} turns it off). Live judge 21/0/2 with Christmas on.
- LIVE ~05:55, 6 Dec: main = city-integration 85c46e4 (+ brand flags with cloth physics ON; ?flags=0 hides). Live judge 21/0/2, Christmas on.

## FINAL STATE (6 Dec, 11:30) — submitted version
- **LIVE:** https://vibetribe.apps.breezedeploy.dev = `main` (merge of `city-final` 83ae8be). Deployed 11:26.
- **Live checks after deploy:** judge e2e 21 passed, 0 failed, 2 skipped (approve steps skip on public URLs by design; MCP + API key + PDF + PNG gates are in those 21); STEP INSIDE on live lands in the 3D brand space; no page errors. Season = christmas (turn off: /admin, or POST /api/season {"season":"none"} as admin).
- **Pre-deploy gate on this tree:** judge --approve 23/23 (fresh DB), live-like judge 21/0/2, HOLO perf gate PASS, brand sweep 35/35 on desktop + phone (run on a0df4aa = this tree minus the boot->home dissolve commit).
- **In this version:** CRT boot -> clean film-strip home -> district above the clouds (scroll to descend); city with 12 storefront archetypes for the brand buildings, CC0 detail atlas, waving labels, flags (2.25x), soft map edges, billboards, clouds, living city (presence, construction spectacle, feed ticker), day/night maquette concept (NIGHT default, no flare), seasons; 3D toon rooms + walk-in brand space (chat, voice/video/screen share, doorbell, lock), room editor (62 items, 8 templates), owner links + downloadable files, guided tour, follow alerts, Tribe Charts, live agent build view, MCP/API tools.
- **Known gaps:** fascia text on storefronts is only a few px tall at home zoom (floating labels identify brands there); on phone most flags are faded at home zoom; strict NATs need a TURN server for calls (LIVE_TURN_* env); KTX2 textures not wired (WebP in use); day look is the weaker of the two looks; README/docs/DEMO.md were not updated for this final flow.
- **Agents:** all stopped. Orca could not start new sessions from ~04:30 (it refused with "couldn't open this chat's history"); the last lanes ran as background agents of the coordinator session. Worktrees remain under C:\Users\Kevin\orca\workspaces\dollarvibeclubhackathon\ (their .next caches were deleted to free disk; C: had 0.3 GB free at 08:50).
