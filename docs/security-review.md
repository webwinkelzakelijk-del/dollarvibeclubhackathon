# Vibe Tribe security and correctness review (lane S)

Reviewed on 5 Dec 2026 against `main` @ 806e56a. Scope: every route under `src/app/api/**` and `src/app/oauth/**`, the MCP server (`src/app/api/mcp`, `src/lib/mcp`, `src/extensions/mcp/*`), the server actions (`src/app/dashboard/kits/actions.ts`), and the shared core (`src/lib/*`).

Every fix is small and marked in the code with a `SECURITY (lane S)` comment. Line numbers below refer to the patched files.

## Summary

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | **High** | Untrusted SVG logos rasterised by resvg can read local files (and `/dev/zero`), reachable **without auth** | Fixed |
| 1b | **High** | `GET /api/city/preview` (public) interpolated unvalidated spec colours into SVG rendered by resvg (same local-file read / DoS) | Fixed |
| 2 | **Medium** | CSRF from sibling `*.apps.breezedeploy.dev` apps (SameSite=Lax does not cover same-site), plus login CSRF | Fixed |
| 3 | **Medium** | No brute-force limit on password login (two endpoints) and no sign-up throttle | Fixed |
| 4 | **Medium** | Profile URLs accept `javascript:` / `data:` and are rendered into raw HTML (`/embed/<slug>`) | Fixed |
| 5 | **Medium** | Open redirect: `/oauth/authorize` bounced errors to any DCR-registered https `redirect_uri` with no user interaction | Fixed |
| 6 | Low | Public SSE stream broadcast the curator's private "send back" note and unapproved draft names | Fixed |
| 7 | Low | Unauthenticated broadcast endpoints (presence, avatars) and CPU-bound public renders had no throttle | Fixed |
| 8 | Low | No request-body cap; unbounded passwords hit scrypt | Fixed |
| 9 | Low | OAuth consent, console and admin pages could be framed (clickjacking) | Fixed |
| 10 | Low | Dynamic client registration had no throttle | Fixed |
| 11 | Low | CSV export formula guard missed leading TAB/CR | Fixed |
| 12 | Low | SVG sanitizer let a subtree switch namespace (`<g xmlns="…xhtml">`) | Hardened |
| 13 | Info | Rate-limit IP comes from the first `X-Forwarded-For` hop | Documented |

The items checked and found sound are listed at the end, with the verification evidence.

---

## 1. High: resvg reads local files from untrusted SVG (unauthenticated)

**Where:** `src/lib/room-kits/index.ts:52` `prepareLogo()`, reached from the **public** `POST /api/v1/kits/:id/render` (`brand.logo`), `POST /api/v1/drafts {kit}`, MCP `create_room_from_kit` and the kits server action. The same pattern exists in `src/lib/brand-import/index.ts:47` (a logo SVG fetched from any website) and `src/features/share/server/resvg.ts:157` `logoDataUri()` (logos on OG and share images).

**Problem:** member-supplied `data:image/svg+xml` logos were only regex-checked for `<script>` and `on*`, then passed to resvg. resvg does not fetch URLs, but it **does** resolve `<image href="/absolute/path">` against the local filesystem. I confirmed this: with the installed `@resvg/resvg-js`, `<image href="C:/…/public/brand/mark-512.png">` renders the file from disk (1122 opaque pixels; the `file://` and `https://` forms render nothing). The comment in brand-import ("resvg never fetches external resources") was wrong for local paths.

**Exploit:** `curl -X POST /api/v1/kits/office/render -d '{"brand":{"primary":"#E5322D","logo":"data:image/svg+xml;base64,<svg><image href=\"/dev/zero\"/></svg>"}}'` makes the process read an endless file into memory, which crashes the 512 MiB container. That is an unauthenticated one-request DoS. The same request with an image path returns any image on the server inside the kit SVG. A hostile website does the same through brand import.

**Fix:** new `svgHasExternalRefs()` (`src/lib/svg-sanitize.ts:326`). It rejects any SVG with a DOCTYPE/ENTITY, or any `href`/`*:href` that is not a `#fragment` or an embedded `data:image/png|jpeg|gif|webp`. It is enforced before every resvg call on untrusted SVG: `room-kits/index.ts:62`, `brand-import/index.ts:55` and `share/server/resvg.ts:172`. Room art itself already goes through `sanitizeSvg()` (only `#id` and raster data URIs survive). The public kit endpoints are also throttled (see 7).

## 1b. High: SVG injection in the public building preview (`/api/city/preview`)

**Where:** `src/app/api/city/preview/route.ts`, merged into main after the first review pass. It feeds `src/features/city/server/building.ts` `buildingPreviewPng()`.

**Problem:** `?spec=` is base64url JSON from an unauthenticated URL. It was only checked for `name`, then `building.facade` and `building.accent` (and `brand.*`) were written into SVG attributes without escaping, and the result was rendered by resvg. When the hex parse fails, `styleColours()` falls back and passes the raw string through. Verified: `facade = '#ffffff"/><image href="/dev/zero"/><rect fill="'` injects a real `<image>` element into the SVG.

**Exploit:** a single unauthenticated GET reads `/dev/zero` (DoS), or returns any image on the server's disk inside the public, 24-hour-cacheable PNG.

**Fix:** the spec is now parsed with the profile schemas (`BrandSchema` without `logo`, `BuildingSchema.partial()`: hex colours, enum style and rooftop, length caps). It is throttled to 120/min per client. `buildingPreviewPng()` also refuses any composed SVG that fails `svgHasExternalRefs()`. Verified: the injected spec returns `400 Invalid spec: building.facade Use a #RRGGBB hex colour`, and a valid spec (as built by MCP `design_building`) still returns a 35 KB PNG.

## 2. Medium: CSRF from sibling apps, and login CSRF

**Where:** all cookie-authenticated `POST/PATCH/DELETE` routes (for example `/api/admin/versions/:id/approve`, `/api/keys`, `/api/auth/pay`, `/api/rooms/:slug/vote`), plus `/api/auth/login|signup` and `/oauth/authorize/session`.

**Problem:** the session cookie is `SameSite=Lax`, which stops cross-*site* requests. Vibe Tribe runs on `vibetribe.apps.breezedeploy.dev`, though, so every other app on `*.apps.breezedeploy.dev` (other hackathon entries) is the **same site**, and its forms and `fetch(…, {credentials:"include"})` carry our cookie. Nothing checked `Origin`.

**Exploit:** a page on `evil.apps.breezedeploy.dev` auto-submits a form to `/api/admin/versions/<their draft>/approve` while an admin judge is signed in, which puts the attacker's room on the map. It can also mint API keys or vote. A cross-site form to `/api/auth/login` signs the victim into the attacker's account (login CSRF).

**Fix:** `src/proxy.ts` (Next 16 proxy, matcher `/api/*` except `/api/events`, plus `/oauth/*`). For unsafe methods, requests that carry our session cookie, and every sign-in/sign-up/consent post, must be same-origin: `Sec-Fetch-Site: same-origin|none`, or a matching `Origin` for browsers that don't send it. Bearer-token calls (agents, MCP) and cookie-less server-to-server calls (curl, CLIs) are unaffected. Server Actions already have Next's own Origin check.

## 3. Medium: password brute force and account farming

**Where:** `src/app/api/auth/[action]/route.ts` (login, signup) and `src/app/oauth/authorize/session/route.ts` (inline sign-in/sign-up on the consent screen).

**Problem:** unlimited password guesses and unlimited new accounts. Every account gets one vote per room, so accounts could be farmed to stuff votes, guestbooks and chat.

**Fix:** `src/lib/rate-limit.ts`:
- `loginGate()` and `loginResult()`: at most 10 wrong passwords per **username** per 15 minutes (independent of IP, so rotating proxies doesn't help), and 40 attempts per client per 15 minutes. A successful login resets the counter.
- `signupGate()`: 30 sign-ups per client per hour.
- Passwords are capped at 200 characters and usernames at 100.

These are wired in at `api/auth/[action]/route.ts:45` and `oauth/authorize/session/route.ts:63`.

## 4. Medium: `javascript:` URLs in profiles, rendered into raw HTML

**Where:** `src/lib/profile.ts`: `cta.url`, `contact.url`, `featuredWork[].url` and `website` used `z.string().url()`. Zod v4 accepts `javascript:alert(1)` and `data:text/html,…` (confirmed). `src/features/share/server/embed-html.ts:99` writes `cta.url` into an `<a href>` in a hand-built HTML document served from our origin (`/embed/<slug>`).

**Exploit:** a member saves a draft with `cta.url = "javascript:…"`. Once a curator approves it, clicking the CTA in the embed card runs script on the Vibe Tribe origin, with the visitor's session (for example to mint an API key). In practice this was blunted by the embed's hash-only `script-src` CSP and by React 19 blocking `javascript:` hrefs, but the stored value was still dangerous for any other consumer, including agents, the PDF and future pages.

**Fix:** `HttpUrl` (`profile.ts:14`) accepts only absolute `http(s)://` URLs of up to 2000 characters, for every profile link (MCP, REST, PNG form and kits all share this schema). The embed also refuses a non-http(s) CTA at render time, which covers rooms approved before this change. Verified: `POST /api/v1/drafts` with a `javascript:` CTA now returns `400 "Use an http:// or https:// link"`.

## 5. Medium: open redirect on `/oauth/authorize`

**Where:** `src/lib/oauth.ts:379` `checkAuthorizeRequest()`.

**Problem:** anyone can register an https `redirect_uri` through dynamic client registration. Invalid requests (wrong `response_type`, missing PKCE) were then redirected to that URI **without any user interaction**, so `https://vibetribe…/oauth/authorize?client_id=X&redirect_uri=https://evil.example/&response_type=x` was a clean open redirect on our domain, useful for phishing.

**Fix:** errors are only bounced to loopback or native-app-scheme redirect URIs, which is what Claude Code, Codex and Gemini CLI use (RFC 8252). https clients see the error on our page instead. Verified: the https case now returns 200 with the error page (`docs/screenshots/s/oauth-open-redirect-blocked-*.png`), and the loopback case still returns a 307 to `http://127.0.0.1:…/callback?error=…`.

## 6. Low: private data on the public SSE stream

**Where:** `src/lib/rooms.ts:136, 234` and `src/app/api/events/route.ts`.

**Problem:** `/api/events` is public, and `room.changes_requested` carried the curator's private note while `room.submitted` carried the unapproved draft's business name.

**Fix:** neither field is emitted any more (no client read them), and `redact()` (`events/route.ts:56`) strips them from older persisted events on replay.

## 7. Low: unthrottled broadcast and render endpoints

**Where:** `POST /api/presence`, `/api/community/presence` and `/api/game/presence` (unauthenticated, fanned out to every viewer through LISTEN/NOTIFY), and `POST /api/v1/kits/:id/render` and `GET /api/v1/kits/:id/preview.png` (public resvg renders).

**Fix:** generous per-tab and per-client limits that sit well above normal client rates: presence 20/min per tab, avatars 480/min per tab (clients send about 4/s while moving), kit render 90/min and kit thumbnails 240/min per client.

## 8. Low: request size

**Problem:** route handlers read whole bodies into memory on a 512 MiB container, and there was no password length cap.

**Fix:** `src/proxy.ts:52` returns 413 for bodies declared over 8 MB under `/api` and `/oauth` (the largest legitimate body, a 4 MB PNG as base64 JSON, is about 5.6 MB). Passwords are capped (see 3). The existing per-feature limits still apply: SVG 2 MB, PNG 4 MB, logo 200 KB, text fields capped by zod.

## 9. Low: clickjacking

**Fix:** `next.config.ts:7` sends `X-Frame-Options: DENY` and `frame-ancestors 'none'` on `/oauth/*`, `/dashboard/*`, `/admin/*`, `/login`, `/signup` and `/me/*`. `/embed/<slug>` stays frameable on purpose. All responses also get `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`, and `X-Powered-By` is removed.

## 10. Low: client registration flood

**Fix:** `src/app/oauth/register/route.ts:15` allows 30 registrations per client per hour (429 `too_many_requests`).

## 11. Low: CSV injection

**Fix:** `src/app/api/business/leads/export/route.ts:7` now also prefixes cells that start with TAB or CR.

## 12. Low: SVG namespace switching

**Fix:** `src/lib/svg-sanitize.ts:191`: `xmlns` and `xmlns:xlink` attributes are kept only with the SVG and XLink namespace values.

## 13. Info: rate-limit client key

All in-memory limiters (the existing leads and analytics ones and the new ones) key on the **first** `X-Forwarded-For` hop. If the breezedeploy edge appends to a client-supplied XFF, the IP part can be spoofed. That is why login also limits per username. If the edge sets no XFF at all, every visitor shares one bucket; the IP limits are sized so that this would not hurt normal use. **Recommendation:** check what the edge sends, and if it appends, key on the last hop.

---

## Checked and found sound

- **Drafts stay private.** `getVersionForViewer` (`src/lib/rooms.ts:104`) serves a non-approved version only to its owner or an admin, for `/api/art/<id>` and its `?w=` thumbnails, `/api/v1/drafts/:id`, `preview.png`, MCP `get_draft` and `submitDraft`. Verified: anonymous `GET /api/art/<draftId>` returns 404 and the approved version returns 200.
- **IDOR.** API key revoke, lead status and export, analytics (admin, owner or DEMO seed data only), launches (`managedRoom` / `ownedLaunch`), collections (`ownCollection`), chat and guestbook moderation (`isModerator`), donations (atomic `balance >= amount` debit), thank-yous, polls (poll bound to its room, one vote per key) and the admin routes (`requireAdmin`) all check the right user.
- **OAuth.** PKCE S256 is enforced (`plain` is refused). `redirect_uri` must match exactly, except that loopback matches on any port. Codes are single-use (atomic `UPDATE … WHERE used_at IS NULL`), expire after 10 minutes and are stored as sha256. Refresh tokens rotate (the old one is revoked atomically). Access tokens, refresh tokens and API keys are stored as sha256 only. The consent form relies on the same-origin proxy check plus SameSite.
- **SSRF.** The only server-side fetch of user-supplied URLs is brand import, which already uses the hardened `safeFetch` (DNS pinning, private/metadata ranges, redirect re-checks, size and time caps; `net.test.ts` 6/6 pass). OG, share, snapshot, GitHub-style cards and embeds render from the database and do no outbound fetches. The only other outbound call is `api.anthropic.com` with a fixed URL.
- **XSS.** There is no markdown renderer. All four `dangerouslySetInnerHTML` uses are numeric boot data or server-generated QR SVG. Guestbook, chat, testimonials (scaffold only), sign text and profile text go through React escaping, `esc()` in the raw-HTML embed and ticket pages, or `esc()` in the kit and share SVG builders. Room art is always served with `default-src 'none'` CSP and `nosniff`, and rendered through `<img>`.
- **SVG sanitizer.** `src/lib/svg-sanitize.test.ts` runs 31 known vectors through `sanitizeSvg()`, all neutralised: `<script>`, namespaced script, `on*`, `<use href>` to external and to `data:image/svg+xml`, `<image>` to remote and local paths, `javascript:` with entity and tab tricks, `<animate>`/`<set>` targeting `href`, CSS `url()`, `@import`, CSS-escaped `@import`/`url()`, entity bombs, external entities, `foreignObject`, `iframe`, `feImage`, `data:text/html`, the CDATA style breakout, `textPath`/`mpath` external, and an XHTML namespace subtree. Two further tests cover legitimate art and `svgHasExternalRefs()`, for 33/33 passing.
- **Secrets.** Nothing secret is tracked in git (searched for Anthropic/Stripe/GitHub/AWS key patterns, `postgres://user:pass@` and `.env` files). The only `NEXT_PUBLIC_*` variables are the public site URL. Nothing logs tokens or passwords. The session cookie is `httpOnly`, `SameSite=Lax`, `Secure` in production, and stores only a sha256 server-side.
- **Uploads.** PNG uploads are signature- and IHDR-checked, limited to 512 or 1024 square before decoding (no decompression bomb) and to 4 MB, with `Content-Length` pre-checked. SVG is limited to 2 MB.

## Verification (local prod build on :3120)

- `npm run typecheck` and `npm run build`: green.
- `npm run judge:e2e -- --base http://localhost:3120`: **23 passed, 0 failed** (all four gates, the OAuth dance, review and share, desktop and phone browser runs).
- `npx tsx --test src/lib/svg-sanitize.test.ts`: 33/33. `src/lib/brand-import/net.test.ts`: 6/6.
- curl, after the fixes:
  - public kit render with a local-file logo: no image embedded (a plain logo still renders);
  - `POST /api/keys` with the cookie and `Sec-Fetch-Site: same-site`: 403; with a foreign `Origin`: 403; same-origin: 201;
  - cross-site login: 403;
  - `javascript:` CTA: 400;
  - OAuth error with an https client: 200 error page; with a loopback client: 307 bounce;
  - 10 wrong passwords: 401, then 429 (also for the correct password, for 15 minutes);
  - `/oauth/authorize`: `X-Frame-Options: DENY`; `/embed/*`: still frameable;
  - 9 MB body: 413.
- Screenshots: `docs/screenshots/s/oauth-open-redirect-blocked-{desktop,phone}.png`, `docs/screenshots/s/login-bruteforce-429-{desktop,phone}.png`.

## Files touched

`next.config.ts`, `src/proxy.ts` (new), `src/lib/rate-limit.ts` (new), `src/lib/svg-sanitize.ts`, `src/lib/svg-sanitize.test.ts` (new), `src/lib/profile.ts`, `src/lib/oauth.ts`, `src/lib/rooms.ts`, `src/lib/room-kits/index.ts`, `src/lib/brand-import/index.ts`, `src/features/share/server/resvg.ts`, `src/features/share/server/embed-html.ts`, `src/app/api/auth/[action]/route.ts`, `src/app/oauth/authorize/session/route.ts`, `src/app/oauth/register/route.ts`, `src/app/api/events/route.ts`, `src/app/api/presence/route.ts`, `src/app/api/community/presence/route.ts`, `src/app/api/game/presence/route.ts`, `src/app/api/v1/kits/[id]/render/route.ts`, `src/app/api/v1/kits/[id]/preview.png/route.ts`, `src/app/api/business/leads/export/route.ts`, `src/app/api/city/preview/route.ts`, `src/features/city/server/building.ts`, `docs/security-review.md`, `docs/screenshots/s/*`.
