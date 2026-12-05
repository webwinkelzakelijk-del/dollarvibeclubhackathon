# Vibe Tribe

> **Pitch.** Vibe Tribe is a premium, living business district for **brands, businesses, freelancers and vibe coders**. You don't fill in a profile form: your own AI agent builds your branded building and room through MCP or an API key (or you upload a PNG), a curator approves it, and it opens on a shared city map where visitors walk in, meet you, follow your launches and message you. Members pay for **presence and reach**: a listing ($10), then Pro ($29/mo: prime plot, analytics, lead form, launches) and Flagship ($199/mo: 2×2 plot, plaza billboard, tour stop, custom domain), all simulated in this demo. **It grows by itself:** every new business adds a building next to its neighbours, launches and votes bring visitors back, share links and embeds bring new ones in, and every visitor who signs up can open the next room.

**A business district on an isometric map, where every business gets its own room.** A business owner signs up, pays a simulated $10 listing fee, connects their own AI agent and asks it to build a room. The agent designs the art, writes the profile and saves a private draft. A curator approves it and it opens on a plot of the map, live. Visitors pan and zoom around Tribe Center, step into a room, tap its mainframe and meet the owner: story, numbers, call to action, lead form, launch events.

**Live:** https://vibetribe.apps.breezedeploy.dev · built for the DollarVibeClub "Vibe Tribe" buildathon (December 2026).

> All payments in Vibe Tribe are **simulated** and labelled that way. No real money moves and no card details are stored.

---

## Contents

1. [Judge access](#judge-access) · [3-minute demo script](docs/DEMO.md)
2. [Test the four gates](#test-the-four-gates-step-by-step)
3. [Feature tour](#feature-tour)
4. [Architecture](#architecture)
5. [Local setup](#local-setup)
6. [Deployment](#deployment)
7. [Environment variables](#environment-variables)
8. [Licenses and third-party assets](#licenses-and-third-party-assets)

---

## Judge access

| Account | Password | Role |
|---|---|---|
| `admin`, `tommy`, `judge1` … `judge5` | value of `SEED_PASSWORD` (default **`vibetribe-demo`**) | member **and** curator (admin) |
| `demo` | same | member only (simulated $10 paid, agent not connected). Created by the demo seed: an admin runs `POST /api/demo/seed` once (see [docs/DEMO.md](docs/DEMO.md)) |

- Sign in at **`/login`**. Every seeded account is both a member and a curator, so one judge can build a room and approve it.
- Seeded accounts start **unpaid and unconnected**, so you go through the real member flow.
- Ten demo brands are already on the map. Their analytics and leads are clearly flagged **DEMO** and never mixed into members' real numbers.
- Signing up with a fresh account (`/signup`) works too.

---

## Test the four gates step by step

Every route below ends in the same place: a **private draft** that only the owner and curators can see. A curator then approves it (the room is placed on the map) or sends it back with a note.

> Prefer a script? `npm run judge:e2e -- --base https://vibetribe.apps.breezedeploy.dev` walks all four gates, review and sharing against a running deployment and prints PASS / FAIL / SKIP (`scripts/judge-e2e.ts`, details in [docs/judge-test.md](docs/judge-test.md); default base `http://localhost:3000`; on a public base the approval step is skipped unless you add `--approve`). The browser checks also run on their own, in both engines: `ENGINES=2d,3d BASE_URL=https://vibetribe.apps.breezedeploy.dev ROOM_SLUG=dollarvibeclub npx --prefix e2e playwright test -c e2e/playwright.config.mjs share-link`.

### 0 · Become a member (2 minutes)

1. Sign in as `judge1` → you land in the **Owner console** (`/dashboard`).
2. **Overview → Pay $10**: a simulated checkout with a pre-filled test card. Click **Pay $10.00 (simulated)**.
3. **Build** (`/dashboard/build`): the MCP server URL, ready-to-copy commands for each agent, and API keys.
   The build routes unlock after the first **real** authenticated agent call. The console flips to **Agent connected ✓** by itself.

### Gate 1 · Remote MCP server

MCP URL: `https://vibetribe.apps.breezedeploy.dev/api/mcp` (Streamable HTTP, OAuth 2.1 with dynamic client registration).

| Agent | Add the server | Sign in |
|---|---|---|
| Claude Code | `claude mcp add --transport http vibetribe https://vibetribe.apps.breezedeploy.dev/api/mcp` | run `/mcp` → **vibetribe** → **Authenticate** |
| Codex CLI | `codex mcp add vibetribe --url https://vibetribe.apps.breezedeploy.dev/api/mcp` | `codex mcp login vibetribe` |
| Gemini CLI | `gemini mcp add --transport http vibetribe https://vibetribe.apps.breezedeploy.dev/api/mcp` | `/mcp auth vibetribe` |

Then ask: **"Build my Vibe Tribe room"** — or the fast path: **"Import my brand from https://… and build my room with a kit"** (`import_brand` → `create_room_from_kit` → `preview_room` → `submit_for_review`). In Claude Code you can also use the built-in prompt `/mcp__vibetribe__build_my_room`. The agent calls `get_room_brief`, interviews you, designs the SVG room, checks it with `preview_room`, saves it with `create_room_draft` and, if you agree, calls `submit_for_review`.
Full guide, including API-key auth for MCP: **`/docs/agents`**.

### Gate 2 · API key

```sh
# Console → Build → API key → "Create key" (shown once)
export VT=vt_live_...            BASE=https://vibetribe.apps.breezedeploy.dev
curl -s $BASE/api/v1/me -H "Authorization: Bearer $VT"                  # connects your agent
curl -s $BASE/api/v1/template                                            # canvas, rules, profile schema, example SVG
curl -s -X POST $BASE/api/v1/drafts -H "Authorization: Bearer $VT" \
  -H "Content-Type: application/json" -d @room.json                      # -> { draft: { versionId, ... } }
curl -s $BASE/api/v1/drafts/VERSION_ID/preview.png -H "Authorization: Bearer $VT" -o preview.png
curl -s -X POST $BASE/api/v1/drafts/VERSION_ID/submit -H "Authorization: Bearer $VT"
```

`room.json` = `{ "profile": {…}, "mainframe": {x,y,w,h}, "svg": "<svg …>" }` or `"pngBase64"` instead of `"svg"`. The full schema is in `/docs/agents` and `GET /api/v1/template`.

### Gate 3 · PDF download

**Console → Build → PDF + PNG** (`/dashboard/upload`) → **Download the PDF brief** (`/api/brief`). It contains the room template, art rules, a style reference and the profile questions, ready to hand to any image-capable agent.

### Gate 4 · Transparent PNG upload

On the same page, upload a **512 × 512 RGBA PNG** (transparent background, floor diamond as in the template) and fill in the profile. It is validated (size, real transparency, file limits) and saved as a private draft.

### Approve, then share

1. **Console → My room**: every version with a desktop and phone preview. Click **Submit for review**.
2. **Admin** (`/admin`): new submissions appear live with a soft chime. Pick a plot on the mini map (tiers: Prime, Central, Standard; Pro owners' requests are preselected), then **Approve**. You can also **Send back with a note** instead.
3. The room opens on the world map in real time for everyone (`/`). Its page is `/p/<slug>`.
4. **Share**: the share sheet on the room/profile offers a link, QR code, embed widget and social cards. Open `/p/<slug>` on a **phone** too: the map, the room and the profile are fully touch-friendly.
5. Edit and resubmit: visitors keep seeing the last approved version until the new one is approved.

---

## Feature tour

| Area | Where | What |
|---|---|---|
| World map (2D) | `/` | Isometric district with a day and night cycle, pan/zoom (touch + mouse), brand-coloured pavilions, votes that stack tower floors, walking visitors and residents, live **construction animation** + "New neighbour moved in" when a room is approved |
| **3D city** | `/` → **3D** button, or `?engine=3d` | three.js city with an orthographic camera matched to the 2D map: every brand's building (style, floors, facade light, rooftop, sign), hover highlights, day/night lighting, quality tiers (Low / Medium / High) |
| Room + profile | `/p/<slug>` | Enter a room, tap the mainframe → full profile: story, audience, dated metric, CTA, featured work, contact, guestbook, poll, supporters, team |
| **Building designer** | `/dashboard/building`, MCP `design_building` | The brand's exterior on the city map: style, floors, colours, rooftop, holographic sign, logo on the facade; day + night previews; saved as a draft for approval |
| **Spaces** | MCP `apply_space_preset`, `place_object`, `set_screen`, `add_hotspot`, `save_space_draft` (and `/dashboard/space` where the editor page is deployed) | Customise the plot and interior: one-click presets (launch stage, retail, studio, agency, café, tech) in brand colours, screens, hotspots, atmosphere |
| **Room kits** | `/dashboard/kits`, MCP `list_room_kits` / `create_room_from_kit` | Ready-made branded rooms per industry, rendered in the brand's colours: a finished room in under a minute |
| **Brand import** | Console → Kits (step 0), MCP `import_brand`, `POST /api/v1/brand-import` | Paste a website: name, colours, logo, building and kit are proposed (SSRF-hardened fetch); the agent confirms before saving |
| **Showcase** | profile tabs **Work**, **Milestones**, **Testimonials**; `/dashboard/showcase` | Featured projects with live demos played inside the room, GitHub cards, milestones, moderated testimonials, "Hire" / "Book a call", availability pill on the map |
| **Connect** | Hud (top-right), `/me/inbox`, profile **More** + **Team** tab | Connection requests, private messages and **Message the owner**, inbox with unread badge, room teams (collaborators), private groups with pinned rooms, **People here now**; message content never travels over the public event stream |
| Launches | `/dashboard/launches`, profile **Launch** tab | Launch events with countdown, RSVPs, tickets (simulated), follow + updates, fireworks in brand colours |
| Discovery | on the map | Search, matchmaking walkways, a narrated **guided tour** (Claude-written if `ANTHROPIC_API_KEY` is set), new arrivals, bookmarks + collections |
| Community | profile tabs | Guestbook, visitor poll, simulated tips + supporter wall, Tribe Center community goal, live room chat |
| Share | share sheet, `/embed/<slug>`, `/share/<slug>` | OG images, QR codes, embeddable widget, A4 poster, map snapshots |
| Owner console | `/dashboard` | Overview, My room, Build (MCP / API / Kits / PDF + PNG), Building, Showcase, Launches, Polls, Analytics, Leads, Plan, Settings |
| Curator queue | `/admin` | Live queue with a chime, desktop + phone previews, plot picker with tiers, approve / send back with a note, history |
| Plans + business | `/pricing`, `/dashboard/plan`, `/dashboard/analytics`, `/dashboard/leads` | Starter $10 · Pro $29/mo · Flagship $199/mo (simulated); privacy-safe analytics (no IP or personal data), lead inbox with CSV export; demo-brand numbers are flagged **DEMO** |
| Agent tools | MCP (50 tools) | Core room tools plus every feature: `import_brand`, `design_building`, `apply_space_preset`, `add_project`, `schedule_launch`, `create_poll`, `search_rooms`, `list_inbox`, `reply_message`, `invite_teammate`, `get_share_kit`, … |
| **Security review** | [docs/security-review.md](docs/security-review.md) | Full review of every route, the MCP server and OAuth: SSRF-safe rendering, CSRF guard (`src/proxy.ts`), login/sign-up throttles, URL scheme checks, open-redirect fix, request-body caps, anti-framing, SVG sanitiser hardening |

### Screenshots
`docs/screenshots/world/` (map, night, construction video), `docs/screenshots/console/` and `business/` (owner console, plans, analytics, leads), `docs/screenshots/showcase/`, `docs/screenshots/connect/` (two-browser messaging run), `docs/screenshots/s/` (security fixes), `docs/art/` (3D city kit, brand import), `docs/game-shots/` (visitors), `docs/share/`. Gate walkthrough: `docs/screenshots/01-…12-*.png`.

---|---|---|
| World map | `/` | Isometric district with day and night cycle, pan/zoom (touch + mouse), brand-coloured pavilions on glass plinths, live arrivals, votes that stack tower tiles |
| Room + profile | `/p/<slug>` | Enter a room, tap the mainframe → full profile: story, audience, dated metric, CTA, featured work, contact, guestbook, poll, supporters |
| Owner console | `/dashboard` | Overview (room thumbnail, status, numbers, next steps), My room, Build (MCP / API / Kits / PDF + PNG), Launches, Polls, Analytics, Leads, Plan, Settings |
| Curator queue | `/admin` | Live queue, desktop + phone previews, plot picker with tiers, approve / send back, history |
| Plans | `/pricing`, `/dashboard/plan` | Starter $10 one-time · Pro $29/mo (plot choice, analytics, lead form, launches, verified badge) · Flagship $199/mo (2×2 plot, billboard, tour stop, custom domain), all simulated |
| Analytics | `/dashboard/analytics` | Visitors, profile opens, CTA clicks, leads, RSVPs, a 7/30-day chart, visitor steps from map view to CTA click, `?ref=` referrers. No IP or personal data stored |
| Leads | `/dashboard/leads` | Inbox for the profile contact form (rate-limited + honeypot), status, CSV export |
| Launches | `/dashboard/launches` | Launch events with countdown, RSVPs, follow + updates, fireworks in brand colours |
| Discovery | on the map | Search, matchmaking walkways, a narrated guided tour (Claude-written if `ANTHROPIC_API_KEY` is set), new arrivals, collections |
| Share | share sheet, `/embed/<slug>`, `/share/<slug>` | OG images, QR codes, embeddable widget, map snapshots |
| Community | profile tabs | Guestbook, visitor poll, simulated tips + supporter wall, live room chat |
| Agent tools | MCP | Core tools (`get_room_brief`, `create_room_draft`, `preview_room`, `submit_for_review`, …) plus feature tools from the plugins: `schedule_launch`, `post_update`, `create_poll`, `search_rooms`, `get_share_kit`, … |

---

## Architecture

```
Next.js 16 (App Router, TypeScript, Tailwind v4)  ─ one container, `npm start`, readiness GET /api/health
 ├─ src/app/            pages + route handlers (route params are async in Next 16)
 ├─ src/lib/            shared core: auth, rooms (draft → submit → approve), profile schema, room template,
 │                      events (SSE), art (hash + thumbnail LOD), MCP server + OAuth, business layer
 ├─ src/db/             Drizzle schema + append-only SQL migrations (core + per-lane files), seed
 ├─ src/extensions/     WORLD PLUGIN CONTRACT: the map is the host; features are plugins
 ├─ src/features/       plugin implementations (city3d, space, showcase, connect, game, launches, discovery,
 │                      share, community, demo seed)
 └─ art/                offline art pipeline (Blender + Node) → committed SVG/WebP assets
```

- **Database.** Production: Postgres (`DATABASE_URL`). Locally, with no `DATABASE_URL`, an embedded **PGlite** database in `./.data/pglite`. Both are migrated automatically on first access from `src/db/migrations.ts` (append-only, lane-prefixed ids) and seeded when empty.
- **Room lifecycle.** Every route (MCP, REST, PNG upload, web) goes through `src/lib/rooms.ts`: `createDraft` → `submitDraft` → `approveVersion` / `requestChanges`. Visitors only ever see `rooms.approved_version_id`.
- **Live updates.** `emitEvent()` stores each event in `events` and fans it out with Postgres **LISTEN/NOTIFY**. `/api/events` streams it as **Server-Sent Events** with `Last-Event-ID` replay. This works across instances and survives scale-to-zero.
- **Plugin contract.** `src/extensions/types.ts`: a plugin exports one `WorldExtension` with world-space and screen-space slots, profile tabs and MCP tool contributions. It reads world state through `useWorld()`, and `src/lib/iso.ts` holds the projection helpers.
- **Room template.** `src/lib/room-template.ts`: a 512 × 512 canvas, a 2:1 floor diamond, light from the upper left and a declared mainframe box. This one contract is shared by MCP, REST, the PDF brief, PNG upload and the renderer. Art is always served through `/api/art/<id>` as `<img>` with a strict CSP, after SVG sanitising (`src/lib/svg-sanitize.ts`).
- **Art pipeline** (`art/`, see `art/README.md`). Blender renders every seed room and the world pieces with one shared camera and light rig. Node composes the renders with animated SVG overlays into self-contained room SVGs, plus ground, plinth and decor WebPs. Generated outputs are committed, so the app never needs Blender.
- **Business layer** (`src/lib/business/`). Simulated plans, plot tiers, privacy-safe analytics (`POST /api/analytics/hit`, `track()` in `src/lib/track.ts`), lead capture and the badges endpoint (`GET /api/business/badges`).

---

## Local setup

Requirements: **Node 22+** and npm. No database server needed.

```sh
git clone https://github.com/webwinkelzakelijk-del/dollarvibeclubhackathon.git
cd dollarvibeclubhackathon
npm install
npm run dev                      # http://localhost:3000
```

- The first request creates `./.data/pglite`, runs all migrations and seeds the accounts and demo rooms. To start over: delete `.data/`.
- `SHOW_DEMO_LOGINS=1 npm run dev` shows one-click demo logins on `/login`.
- Checks: `npm run typecheck`, `npm run lint`, `npm run build`.
- End-to-end judge walkthrough against a running server: `npm run judge:e2e` (`scripts/judge-e2e.ts`).
- Dev helpers in `scripts/`, for example `npx tsx --conditions=react-server scripts/lane-d-create-draft.ts <username>`. PGlite is single-process, so stop the dev server first.

---

## Deployment

Production runs on **breezedeploy** (Nixpacks, Node 22, one `shared-1x` container: 0.5 vCPU / 512 MiB, scale-to-zero, Postgres 16 injected as `DATABASE_URL`).

```sh
bash scripts/deploy.sh          # deploys the working tree (only files git tracks; never .data/ or secrets)
bash scripts/deploy.sh --head   # deploys exactly the last commit
```

The script stages what git would track, uploads it, smoke-tests the deployed app (including `GET /api/health`) and prints the URL. It reads the breezedeploy key from `$CONTROL_PLANE_API_KEY` or the local breezedeploy MCP config and never prints it.

Any other Node host works the same way: `npm ci && npm run build && npm start`, with `PORT` and `DATABASE_URL` set.

---

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | production | Postgres connection string. Unset = embedded PGlite in `./.data/pglite` |
| `PUBLIC_URL` | recommended | Public origin used in generated links (PDF brief, MCP/OAuth metadata, share links), e.g. `https://vibetribe.apps.breezedeploy.dev`. `PUBLIC_ORIGIN` / `NEXT_PUBLIC_SITE_URL` are accepted too. Without it, the request's forwarded host is used |
| `SEED_PASSWORD` | recommended | Password of the seeded `admin`, `tommy` and `judge1..5` accounts (default `vibetribe-demo`) |
| `ANTHROPIC_API_KEY` | optional | Claude writes the guided-tour narration; without it a template is used |
| `SHOW_DEMO_LOGINS` | optional | `1` shows one-click demo logins on `/login` |
| `PGLITE_DIR` | optional | Local PGlite directory (default `.data/pglite`) |
| `PORT` | host | Port for `npm start` (set by the platform) |

---

## Licenses and third-party assets

The application code is handed over to DollarVibeClub. Runtime dependencies, with versions from `package-lock.json`:

| Package | Version | License |
|---|---|---|
| next | 16.5.0 | MIT |
| react, react-dom | 19.3.1 | MIT |
| @modelcontextprotocol/sdk | 1.32.2 | MIT |
| @electric-sql/pglite | 0.6.1 | Apache-2.0 |
| drizzle-orm | 0.45.4 | Apache-2.0 |
| postgres | 4.2.0 | Unlicense |
| zod | 4.6.7 | MIT |
| pdf-lib | 1.17.1 | MIT |
| pngjs | 7.0.0 | MIT |
| qrcode | 1.5.4 | MIT |
| fast-xml-parser | 5.12.1 | MIT |
| nanoid | 6.0.2 | MIT |
| server-only | 0.0.1 | MIT |
| @resvg/resvg-js | 2.6.2 | **MPL-2.0** (used unmodified as a library; file-level copyleft only) |
| sharp | 0.34.5 | Apache-2.0. Its prebuilt **libvips** binaries (`@img/sharp-libvips-*`) are **LGPL-3.0-or-later**, dynamically linked and unmodified |

Build and dev tools (not shipped at runtime) are MIT or Apache-2.0: Tailwind CSS, TypeScript, ESLint, drizzle-kit, tsx and the `@types/*` packages. Among transitive runtime packages, almost all are MIT, ISC, Apache-2.0, BSD or 0BSD. The exceptions are `caniuse-lite` (CC-BY-4.0, browser data used by the build tooling) and `pako` (MIT + Zlib).

**Fonts.** Geist and Geist Mono (SIL Open Font License 1.1). They are loaded via `next/font` and bundled as TTF in `src/features/share/fonts/` for image rendering.

**Art is made by code.** Every visual asset in the product is generated by this repo:
- **Blender, driven headlessly by Python scripts** (`art/blender/*.py`): room renders, plinths, plaza, ground tiles, decor and hero shots, with baked lighting exported as small WebP sprites.
- **Hand-written SVG/CSS**: animated room overlays (`art/overlays/*.mjs`), the logo (`public/brand/vibe-tribe-mark.svg`, `public/brand/vibe-tribe-logo.svg`, `src/app/icon.svg`) and all UI icons.
- **Node composition scripts** (`art/compose.mjs`, `art/world-assets.mjs`, …) assemble the final self-contained SVGs and WebPs, and commit them so the app never needs Blender at runtime.

**AI concept images.** The AI-generated concept boards used during design are **not** part of the app, with one exception that is still in the repo at the time of writing: `public/brief/style-reference.jpg` (the "modular isometric room system" style sheet) is embedded as the style-reference page of the PDF brief (`src/app/api/brief/route.ts`). Delete that file to ship a product with no AI-generated imagery; the PDF then simply omits that page.
