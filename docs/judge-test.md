# Judge test (`npm run judge:e2e`)

An automated replay of the judging script (brief p.20) against any deployment. It is our safety net
for the four eligibility gates: run it before every deploy and after every merge.

```bash
npm run judge:e2e -- --base http://localhost:3000                       # local dev / next start
npm run judge:e2e -- --base https://vibetribe.apps.breezedeploy.dev      # live (no approval, see below)
npm run judge:e2e -- --base https://vibetribe.apps.breezedeploy.dev --approve   # live, full flow
```

| Option | Default | Meaning |
|---|---|---|
| `--base <url>` | `$JUDGE_BASE` or `http://localhost:3000` | Deployment under test |
| `--user`, `--password` | `judge1` / `vibetribe-demo` (`$JUDGE_USER`, `$JUDGE_PASSWORD`) | Admin (judge) account used to approve |
| `--approve` | on for localhost, off otherwise | Approve the test room on a public deployment. It then appears on the live map as `E2E Test Room <run>`, so only use it when that is OK. |
| `--no-browser` | browser on | Skip the Playwright part |
| `--json <file>` | `e2e/artifacts/judge-report.json` | Machine-readable results |

Exit code is `1` when any step FAILs (SKIPs do not fail the run), so it can gate a deploy script.

## What it checks

Every run signs up a brand-new member (`e2e-<random>`), so runs never interfere with each other.

| # | Gate | Step | Pass condition |
|---|---|---|---|
| 0 | - | Health | `GET /api/health` 200 |
| 1.1 | setup | Sign up | `POST /api/auth/signup` 200 + session cookie |
| 1.2 | setup | Simulated $10 | `POST /api/auth/pay`, then `/api/auth/me` shows `membershipPaid` |
| 2.1 | 2 | API key | `POST /api/keys` returns a `vt_live_…` key once |
| 2.2 | 2 | REST draft | `POST /api/v1/drafts` (Bearer key, profile + small animated SVG) 201, status `draft` |
| 2.3 | 2 | Private | `GET /api/art/<id>` anonymous 404, with key 200 |
| 3.1 | 1 | MCP auth challenge | unauthenticated `POST /api/mcp` 401 with `WWW-Authenticate: … resource_metadata=…` |
| 3.2 | 1 | OAuth discovery | protected-resource metadata -> `authorization_servers` -> AS metadata with authorize/token endpoints and PKCE `S256` |
| 3.3 | 1 | `initialize` | with the API key as Bearer; `serverInfo` present |
| 3.4 | 1 | `tools/list` | contains `create_room_draft`, `preview_room`, `submit_for_review` |
| 3.5 | 1 | `tools/call create_room_draft` | returns a `ver_…` id whose art is private |
| 3.6 | 1 | Full OAuth dance | DCR -> `/oauth/authorize` with the member's session -> consent POST -> code -> PKCE token -> `tools/list` with the OAuth token |
| 4.1 | 3 | PDF brief | `GET /api/brief`: `application/pdf`, `%PDF-`, > 5 pages, text contains `512` (saved to `e2e/artifacts/room-brief.pdf`) |
| 5.1 | 4 | PNG upload | generated transparent 512x512 RGBA PNG -> `POST /api/rooms/png` 201, `source=png`, `status=draft`, art private |
| 5.2 | 4 | PNG rejection | an opaque PNG gets 422 with a readable message |
| 6.1 | review | Submit | `POST /api/drafts/:id/submit` (session) or `/api/v1/drafts/:id/submit` (key) -> `submitted` |
| 6.2 | review | Admin login | `judge1` signs in, role `admin` |
| 6.3 | review | Approve | draft is in `GET /api/admin/queue`; `POST /api/admin/versions/:id/approve` places the room |
| 6.4 | review | World | `GET /api/world` lists the room with numeric `x`,`y` |
| 7.1 | share | Share link | `GET /p/<slug>` 200 with an `og:image` meta tag |
| 7.2 | share | OG image | the `og:image` URL returns an `image/*` |
| 7.3 / 7.4 | share | Browser (Playwright) 1440x900 and 390x844 | open `/p/<slug>` -> profile dialog visible -> close -> URL back to `/`, map visible -> back to the world map, pan to the room, tap its floor -> tap the mainframe hotspot -> profile visible again |

**SKIP vs FAIL.** When an endpoint that belongs to an unmerged/undeployed lane answers 404/405,
the step is SKIPPED with the reason and later steps fall back (e.g. without an approval the share-link
checks use the first live room). Real misbehaviour (wrong status, draft visible to the public, missing
header) is a FAIL, printed with the request and the first 400 characters of the response.

## Browser part

The Playwright specs live in `e2e/` as a separate, dev-only package (`e2e/package.json`), so
nothing is added to the app's dependencies or build. The first run installs `@playwright/test`
into `e2e/node_modules` automatically. It drives the locally installed Google Chrome
(`PW_CHANNEL=chrome`); on a machine without Chrome:

```bash
npx --prefix e2e playwright install chromium
PW_CHANNEL=chromium npm run judge:e2e -- --base http://localhost:3000
```

Run the browser part on its own (any live room):

```bash
cd e2e && BASE_URL=http://localhost:3000 ROOM_SLUG=vestige ROOM_NAME=Vestige npx playwright test
HEADED=1 ...   # watch it
```

Screenshots of every stage land in `e2e/artifacts/<project>-1..4-*.png`; failures also keep a trace in
`e2e/test-results/` (`npx --prefix e2e playwright show-trace <trace.zip>`).

Selectors used (world map, Lane C): `[role=dialog][aria-label*="profile"]`, the "Close profile" button,
the "‹ World map" button, `.vt-room[data-slug=<slug>]` and the hotspot button
`aria-label="Meet the owner of <name>"`. Keep these stable or update `e2e/share-link.spec.mjs`.

## Side effects

Each run creates one member account, one API key, an OAuth client, and three draft versions.
With approval (local by default, `--approve` elsewhere) it also places one room named
`E2E Test Room <run>` on the map. Locally, reset with `rm -rf .data`.
