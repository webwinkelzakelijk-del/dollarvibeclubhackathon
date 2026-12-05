# Vibe Tribe — build contracts (read before writing code)

Hackathon: DollarVibeClub solo buildathon "Vibe Tribe". Deadline ~00:15 on 6 Dec 2026.
The world: a full-screen isometric map. Tribe Center (2x2 plaza) in the middle; businesses open
square rooms that grow outward. Visitors pan/zoom, enter a room, click its **mainframe** to open
the owner's full-width profile. Agents build rooms through **MCP**, an **API key**, or the
**PDF brief + transparent PNG upload**. Every route creates a **private draft** -> owner submits ->
**admin approves** (room placed on the map) or sends it back with a note.

## THE FOUR ELIGIBILITY GATES (judges test these with their own agents; all must pass)
1. Remote MCP server: judges paste our URL into Claude Code / Codex / Gemini CLI, link their account, ask it to build a room -> private draft.
2. API key: agent POSTs room data with `Authorization: Bearer vt_live_...` -> private draft.
3. PDF download: the room brief / art sheet for the member's agent.
4. Transparent PNG upload -> private draft.
Routes unlock only after: simulated $10 payment AND a real MCP or API-key connection (`users.agent_connected_at`).

## Stack
- Next.js 16 App Router (Cache Components OFF — plain dynamic rendering), TypeScript, Tailwind v4.
  This is NOT the Next.js in your training data: check `node_modules/next/dist/docs/` before using an API.
  Route handler params are async: `{ params }: { params: Promise<{ id: string }> }`.
- DB: Drizzle. `const db = await getDb()` from `@/db`. Dev = PGlite in `./.data/pglite` (per worktree, auto-migrates + auto-seeds). Prod = Postgres via `DATABASE_URL`.
- Deploy: breezedeploy (Nixpacks, one container, `npm start`, listens on `$PORT`, readiness `/api/health`).

## Shared core (owned by coordinator — extend, don't rewrite; keep signatures)
| File | What |
|---|---|
| `src/db/migrations.ts` | Append-only SQL migrations. Add new entries with lane-prefixed ids; never edit existing ones. |
| `src/db/schema.ts` | Drizzle typings — keep in sync with migrations. |
| `src/lib/auth.ts` | Sessions (`getCurrentUser`, `requireUser`, `requireAdmin`), `createApiKey`, `getUserFromBearer` (API keys AND OAuth access tokens; marks agent connected), `HttpError`, `errorResponse`. |
| `src/lib/rooms.ts` | Room lifecycle: `createDraft`, `submitDraft`, `listVersionsForOwner`, `getVersionForViewer`, `listReviewQueue`, `approveVersion`, `requestChanges`, `openSlots`, `listLiveRooms`, `castVote`. **Every route must go through these.** |
| `src/lib/profile.ts` | `ProfileSchema` + `MainframeSchema` (zod) — the one profile contract for MCP, API, PDF, PNG form. |
| `src/lib/room-template.ts` | 512x512 canvas, 2:1 floor diamond, palette, `ART_RULES`, `towerTiles()`, plaza cells. |
| `src/lib/svg-sanitize.ts` | `sanitizeSvg()` (Lane B may harden). |
| `src/lib/events.ts` | `emitEvent()` + in-process `bus`; `/api/events` streams them as SSE (`event: world`). |
| `src/app/api/art/[versionId]` | Serves room art (public if approved, else owner/admin). Always render art via `<img src>`. |
| `src/app/api/auth/[action]` | `signup`, `login`, `logout`, `pay` (simulated $10), `GET me`. |
| `src/app/api/world` | Public list of live rooms (`LiveRoom[]`). |

Seed accounts (password `vibetribe-demo`, or `SEED_PASSWORD`): `admin`, `tommy`, `judge1`..`judge5` — all admins, start unpaid/unconnected.
Demo rooms: the 10 brands in `src/db/seed-data.ts` at the p.10 square layout. Plaza = cells (0,0),(1,0),(0,1),(1,1).
Iso projection: `screenX = (x - y) * TILE_W/2`, `screenY = (x + y) * TILE_H/2` with TILE_W = 2 * TILE_H.

## Lanes — edit only your own files; touch shared core only by appending
- **Lane A — Agent gateway (gates 1 & 2):** `src/app/api/mcp/**`, `src/app/.well-known/**`, `src/app/oauth/**`, `src/app/api/v1/**`, `src/lib/mcp/**`, `src/lib/oauth.ts`, `src/lib/render-preview.ts`.
- **Lane B — PDF brief + PNG upload (gates 3 & 4):** `src/app/api/brief/**`, `src/app/api/template/**`, `src/app/api/rooms/png/**`, `src/lib/png-validate.ts`, `src/lib/brief-pdf.ts`, `src/components/png-upload-form.tsx`, `src/lib/svg-sanitize.ts`.
- **Lane C — World map:** `src/app/page.tsx`, `src/app/p/**`, `src/components/world/**`, `src/app/api/rooms/[slug]/**` (votes), world CSS.
- **Lane D — Member dashboard + admin queue:** `src/app/login/**`, `src/app/signup/**`, `src/app/dashboard/**`, `src/app/admin/**`, `src/app/api/keys/**`, `src/app/api/drafts/**`, `src/app/api/admin/**`, `src/components/ui/**`.
- **Lane E — Room art:** `src/db/seed-art.ts`, `src/db/seed-art/**`.

## World plugins (lanes F–J) — how feature lanes add to the world without editing Lane C's code
- Geometry: `src/lib/iso.ts` (`TILE_W=256`, `cellTop`, `cellCenter`, `worldToCell`, `roomArtBox`, `roomCanvasToWorld`, `plazaArtBox`, `depth`). The host and all plugins use it.
- Contract: `src/extensions/types.ts` (`WorldExtension` slots: GroundLayer, TileOverlay, ActorsLayer, SkyLayer, ScreenOverlay, Hud+hudDock, profileTabs, ProfileActions; `WorldApi`; `McpToolExtension`).
- State/camera: `useWorld()` from `src/extensions/world-context.ts` — Lane C provides `WorldContext`.
- Each lane owns exactly: `src/extensions/<lane>.tsx` (its WorldExtension), `src/extensions/mcp/<lane>.ts` (MCP tools; Lane A registers `MCP_TOOL_EXTENSIONS`), `src/db/lane-migrations/<lane>.ts` (+ `src/db/schema-<lane>.ts`), `src/features/<lane>/**`, `src/app/api/<lane>/**`, and any pages it lists in its spec. Registry files (`registry.ts`, `mcp-registry.ts`) are coordinator-owned and already import every lane.
- Live events: `emitEvent()` (persisted, replayable) and `broadcast()` (ephemeral, e.g. avatar positions, chat typing) in `src/lib/events.ts`. Fan-out uses Postgres LISTEN/NOTIFY so it works across instances and after cold starts. Clients receive both via the host's single SSE connection: `useWorld().onWorldEvent(cb)`. Never open a second EventSource.
- Lanes: F `game`, G `launches`, H `discovery`, I `share`, J `community`.

## Production constraints (breezedeploy, https://vibetribe.apps.breezedeploy.dev)
- 0.5 vCPU / 512 MiB RAM, scale-to-zero (cold starts; in-memory state is lost on idle and on every deploy). Store everything in Postgres (no disk, no object storage). Keep resvg/PDF work lean.
- Deploy: `bash scripts/deploy.sh` (coordinator only). New deploys lock at 02:30 on 6 Dec 2026.

## Visual language
Dark canvas `#10151D`, outline `#F4F1E9`, signs `#F2C06B`, active screens `#72C6BD`, shadows `#566675`.
Hand-drawn line-art feel, light from upper-left. Motion is a judged bonus: CSS/SVG animation, no 3D models.
The page never scrolls on the world map (fixed viewport, `touch-action: none` on the canvas).

## Working rules
- Commit on your lane branch with clear messages. Do not push to `main`; the coordinator merges.
- Run `npm run typecheck` and `npm run build` before reporting done.
- Use a distinct dev port per lane (A 3101, B 3102, C 3103, D 3104, E 3105): `npx next dev -p 31xx`.
- Never commit secrets. `.data/` is gitignored.

## Performance budget (world page, first view)
JS ≤ 300 KB raw · images ≤ 450 KB · CSS ≤ 60 KB · LCP ≤ 2.0 s · ≥ 55 fps while panning · no layout shift.
Map uses `LiveRoom.thumbUrl` / `thumbUrl2x` (cached PNG thumbnails); `artUrl` (full animated SVG) only when zoomed in or inside a room. All art URLs are content-hashed and immutable.
Plugins: every slot not needed for first paint is `next/dynamic` + `ssr:false`; data loads lazily; one shared ticker; no per-room timers; no backdrop-filter on animated/per-room elements.
