# Vibe Tribe: features and improvements plan (C-9)

Written 6 Dec 2026 by the C-9 product analyst. Sources: the challenge brief PDF (10 pages), README.md, CONTRACTS.md,
the live site https://vibetribe.apps.breezedeploy.dev (default holo flow, desktop 1440 px + phone 390 px) and the
`city-integration` branch at 5a867d5 run locally. Judged twice: as a hackathon judge with a 10-minute attention span,
and as a business owner / freelancer / vibe coder who wants a room that brings people back.

## (a) The brief, requirement by requirement

| # | Brief requirement (page) | Status | Evidence |
|---|---|---|---|
| 1 | One link to a room of your own; visitors meet you, see what you make, find out how to try or buy it (p.1) | PASS | `/p/<slug>` opens the world centred with the profile open; CTA button, website, story (live: `/p/breezedeploy`, desktop + phone) |
| 2 | Each new room adds a neighbour; a visitor who comes for a friend's launch wanders into a studio and returns to see who moved in (p.1) | PARTIAL | Launches, RSVP, follow, guestbook, neighbours all exist as plugins, but the default holo profile mounts `extensions={[]}` (`HoloWorld.tsx`, `FlatWorld.tsx`): no Launch tab, no Follow, no Guestbook on the live site. No "since your last visit" signal. |
| 3 | Tribe Center on a blank full-screen canvas; first ten rooms grow outward from the plaza (p.2) | PASS | 2x2 plaza at (0,0)-(1,1), 10 seed brands on the p.10 layout (`src/db/seed-data.ts`) |
| 4 | Sign-off, ownership hand-over: GitHub repo + third-party licences (p.3) | PASS | `LICENSES.md`, README licence table |
| 5 | A living ecosystem; "what would make someone explore one more room or come back for a launch?" (p.4) | PARTIAL | Districts filter, search, "New" tag in the room list; but no "next room" chaining in the profile and no launch signal on the holo map (see 2) |
| 6 | The arch is the first landmark (p.4) | PARTIAL | The arch is in the logo and the CRT boot; the 3D Tribe Center hub is a glass block, not an arch |
| 7 | Approved room shares an edge with the plaza; later rooms attach to an open edge of an approved neighbour (p.4) | PASS | `openSlots()` in `src/lib/rooms.ts` (edge neighbours of plaza + placed rooms) |
| 8 | One full-screen canvas; pan or zoom; open the full profile from the mainframe; the page never scrolls (p.4) | PASS | holo canvas, pan/zoom/pinch, mainframe hotspot "Meet the owner of NAME", judge e2e 23/23 |
| 9 | Ten demo brands, one room each; Tommy's channel and DollarVibeClub separate (p.5) | PASS | `tommyyipxyz` and `dollarvibeclub` are separate rooms with separate CTAs |
| 10 | Simulated membership + one-time $10 listing payment (p.6) | PASS | Console "Pay $10 (simulated)", labelled everywhere |
| 11 | All three routes unlock only after a real MCP or API-key connection (p.6) | PASS | `assertCanBuild()`; `users.agent_connected_at` set by `getUserFromBearer` |
| 12 | Gate 1 MCP (Claude Code, Codex, Gemini CLI), private draft (p.6) | PASS | `/api/mcp`, OAuth 2.1 + DCR, judge e2e |
| 13 | Gate 2 API key, private draft (p.6) | PASS | `POST /api/v1/drafts`, judge e2e |
| 14 | Gate 3 PDF download (p.6) | PASS | `/api/brief` |
| 15 | Gate 4 transparent PNG upload, private draft (p.6) | PASS | `/dashboard/upload`, `png-validate.ts` |
| 16 | One tile shape (squares, 2x2 plaza); one footprint, camera angle and lighting for every room (p.7) | PASS | `src/lib/room-template.ts`, 512 canvas, 2:1 diamond, light upper-left |
| 17 | Same room template through MCP, API and the art-sheet PDF (p.8) | PASS | `get_room_brief`, `/api/v1/template`, `/api/brief` share `room-template.ts` |
| 18 | Palette (#10151D, #F4F1E9, #F2C06B, #72C6BD, #566675) (p.8, optional) | PARTIAL | City round (C-1) is moving everything onto it; live still shows the old #2F8BFF blue on CTA buttons and the CRT boot |
| 19 | Motion bonus without 2D/3D models (p.8) | PASS | animated SVG rooms (CSS), shader-animated holo city, construction animation |
| 20 | Owner's private preview on both devices; admin queue: approve to place or send back with a note (p.9) | PASS | `/dashboard/room` desktop + phone previews, `/admin` plot picker + note |
| 21 | Future edits go through the same review; visitors keep the last approved version (p.9) | PASS | `approveVersion` supersedes; `listLiveRooms` reads `approved_version_id` only |

Other gaps found on the live site (not in the brief, but a judge will notice):
- `/share/<slug>` (advertised in the README) is a white, unstyled Next.js 404. There is no branded `not-found` or `error` page.
- `/pricing`, `/signup`, `/login`, `/docs/agents` have no `og:image`; there is no `robots.txt` or `sitemap.xml`.
- `viewport.userScalable=false` is set for the whole app (needed on the map), so the content pages cannot be zoomed (WCAG 1.4.4).
- The first-visit CRT boot holds the map for ~10 s and has no visible skip.
- The district has only the 10 brands: the "city" around them is filler, so it reads as a demo, not a place that grows.

## (b) Top 15 improvements, ranked by judge impact / effort

Owner key: **C-9** this lane (content/product, outside the 3D engine), **C-1** palette + boot + HUD skins,
**C-2** city map/blocks, **C-3** room transition, **C-4** holo host + QA.

| Rank | Improvement | Impact | Effort | Owner |
|---|---|---|---|---|
| 1 | Plugin tabs + actions in the holo profile | very high | S | C-9 (adapter) + C-4 (mount) |
| 2 | 24 fictional DEMO brands, placed contiguously by the approval code path | very high | M | C-9 (+ C-2 label LOD) |
| 3 | "Explore one more room": next-neighbour chaining + Surprise me | high | S | C-9 |
| 4 | Next-launch chip on the map with live countdown | high | S | C-9 (component) + C-4 (mount) |
| 5 | Welcome back: "N new neighbours since your last visit" | high | S | C-9 |
| 6 | Tribe Center reads as the brief's arch landmark | high | M | C-2 |
| 7 | Boot: visible Skip, any key/tap skips, repeat visits short | high | S | C-1 |
| 8 | Branded 404 + error pages | medium | S | C-9 |
| 9 | SEO + social: og:image everywhere, robots.txt, sitemap.xml, JSON-LD | medium | S | C-9 |
| 10 | Accessibility: zoomable content pages, skip link, focus, reduced motion | medium | S | C-9 (+ C-1 boot) |
| 11 | Owner "You're live" moment with share kit | medium | S | C-9 |
| 12 | Live/upcoming launch beacon on the building | medium | M | C-2 |
| 13 | Admin: hide/show demo brands toggle | medium | S | C-9 |
| 14 | Phone HUD at 390 px (districts in a sheet, thumb-reach controls) | medium | M | C-1 / C-4 |
| 15 | Performance: first map frame < 2.5 s low tier, art preload on hover | medium | M | C-2 / C-4 |

### Acceptance criteria

1. **Plugin tabs + actions in the holo profile.** The holo and flat hosts provide a `WorldContext` (adapter in
   `src/features/holo-profile/`) and pass the plugin list to `ProfilePanel`. On `/p/dollarvibeclub` the profile shows
   the Launch tab (countdown, RSVP, .ics), Updates, Guestbook, Poll, Supporters, Team, Neighbours, and the actions
   Follow, Share (link, QR, embed), Message the owner, Bookmark. Signed-out visitors get a sign-in prompt, not an error.
   No three.js world plugins (Ground/Actors/Sky layers) mount in holo. Judge e2e 23/23; perf PASS.
2. **Fictional DEMO brands.** About 24 original brands (agencies, SaaS, studios, shops, creators, cafes, fintech,
   games) with original names, short taglines, a category and a plan mix (a few Flagship). Art from the existing room
   kits (`src/lib/room-kits`), no AI images. Each is placed through `submitDraft` + `approveVersion` (open-edge rule),
   after the brief's 10, so the cluster stays contiguous. Profile and hover card say **DEMO**, owner "Demo owner", no
   metrics, testimonials or people photos. Seeded idempotently in the PGlite seed and the admin demo seed endpoint;
   `VT_HIDE_DEMO_BRANDS=1` or the admin toggle hides them. `/p/<slug>` works for each.
3. **Explore one more room.** The profile footer shows "Next door" (the 2-3 nearest live rooms by grid distance, with
   name, category and colour) and a "Surprise me" button; clicking flies to that room and opens its profile. Works with
   the keyboard and on phone.
4. **Next-launch chip.** When any launch starts within 7 days (or is live), the map HUD shows one chip: brand, title,
   countdown ("LIVE NOW" during it). Click = open that room's profile on the Launch tab. Hidden when there is none.
   One shared 1 s timer, no per-room timers.
5. **Welcome back.** A returning visitor (localStorage last-visit timestamp) whose last visit is older than the newest
   `placedAt` sees a toast "3 new neighbours since your last visit" with a "Show me" action that filters the room list
   to them. First visit: nothing. Wrapped in try/catch (private mode).
6. **Arch landmark.** The Tribe Center hub is an arch (or arch-topped gate) in the brief palette, readable at home zoom.
7. **Boot skip.** A "Skip intro" button is visible from the first frame; Esc/Enter/tap skips; repeat visits use the
   short boot; reduced motion shows a static frame.
8. **Branded 404 + error.** `src/app/not-found.tsx` and `src/app/error.tsx` in the holo style (palette, mono labels),
   with "Back to the map" and "Search rooms" links; correct 404 status.
9. **SEO + social.** `metadataBase` + `og:image` on every content page (`/api/og/world` fallback), `robots.ts`,
   `sitemap.ts` listing `/`, `/pricing`, `/docs/agents`, `/signup` and every live `/p/<slug>`, JSON-LD
   `Organization` on `/p/<slug>`.
10. **Accessibility.** Pinch-zoom allowed on content pages (only the world routes lock the viewport), a "Skip to the
    room list" link on the map, visible focus rings on HUD buttons, the room list is a real list of links.
11. **"You're live" moment.** When the owner's room goes live, the console overview shows a celebration card with the
    share link, QR, embed code, poster link and "See it on the map" (flies to the building).
12. **Launch beacon.** A building with a live or < 24 h launch pulses in teal (#72C6BD) from the shared time uniform;
    zero extra draw calls beyond the instanced set.
13. **Demo toggle.** `/admin` shows "Demo brands: shown / hidden" with a switch (admin only); hidden brands vanish from
    `/api/world` and the map live via SSE; the brief's 10 brands are never hidden by it.
14. **Phone HUD.** At 390 x 844: districts list collapses into a sheet, zoom buttons reachable by thumb, no overlaps
    with the owner chip; screenshots in e2e.
15. **Performance.** `node scripts/perf/measure.mjs --world holo` PASS with the extra demo rooms (30-40 buildings);
    first 3D frame < 2.5 s at low tier, 4x CPU.

## Build order for C-9

2 (coordinator asked first) -> 1 -> 3 -> 5 -> 4 -> 8 -> 9 -> 10 -> 11 -> 13. Items 6, 7, 12, 14, 15 go to the 3D/UI
lanes through the coordinator.

## Status (C-9, 6 Dec, after merging city-integration 7aea433)

Done on `webwinkelzakelijk-del/city-features`, each a separate commit: 2 fictional DEMO brands (ee675bc),
1 plugin profile tabs + actions in holo/flat (bc638dc), 4 next-launch chip (35ec4a4), 3 Next door + Surprise me
(b185ad2), 5 welcome back (13dc26d), 8 branded 404/error + /share/<slug> redirect (3b204cc), 9 sitemap, robots,
default og:image, JSON-LD (3dd6e76), 10 zoomable content pages (2303cf2), 11 "You're live" share kit (494a9e2),
13 admin demo-brand toggle (with 2). Verified: `npm run build` OK, judge e2e 23/23 on a fresh DB (35 rooms),
`measure.mjs --world holo` HOLO GATE PASS. Assigned elsewhere: 6, 12, 15 (C-2); 7, 14 (C-6).
