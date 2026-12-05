# Vibe Tribe — 3-minute demo script

**Live:** https://vibetribe.apps.breezedeploy.dev · **Password for every demo account:** `vibetribe-demo` (or `SEED_PASSWORD`)

| Account | Use it for |
|---|---|
| `demo` | The member who builds a room live (simulated $10 already paid, agent **not** connected yet). Created by the demo seed below. |
| `admin` | Curator queue (`/admin`) in a second browser profile. |
| `judge2` | Holds the **prepared fallback draft** (submitted, waiting in the queue). |
| `tommy` | Owner-side extras (inbox, team), optional. |

Brief p.20/21: judges want **all three routes + admin approval**, and *"show us the part that makes this world yours"*.

---

## Pre-demo checklist (T-30 min → T-2 min)

1. **Warm the app** (scale-to-zero: the first request after idle is a cold start of ~5–15 s).
   `curl -s https://vibetribe.apps.breezedeploy.dev/api/health` → `{"ok":true}`, then open `/` once and switch to 3D once so the 3D chunks are cached.
2. **Run the demo seed** (idempotent, admin only). Sign in as `admin` in the browser, then in the DevTools console of the site:
   ```js
   await (await fetch("/api/demo/seed", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ launchInMinutes: 12 }) })).json()
   ```
   It creates `@demo`, moves the **DollarVibeClub "Vibe Tribe launch night"** so its countdown ends ~12 minutes later (fireworks during the demo), opens the DollarVibeClub poll **"What should Vibe Tribe add next?"** with a few votes from the demo accounts, funds the **Tribe Center community goal** partly (simulated tips) and adds a couple of guestbook signatures by the judge accounts. Every step reports `created` / `exists`. Omit `launchInMinutes` to use the next 20:00 Brussels instead. Nothing invents facts about the real brands.
3. **Prepare the fallback draft:** sign in as `judge2`, Console → **Overview → Pay $10**, then **Build → Kits** → pick a kit → fill the short profile → **Create draft** → **My room → Submit for review**. Leave it in the queue.
4. **Agent ready:** in a terminal, `claude mcp remove vibetribe 2>/dev/null; claude mcp add --transport http vibetribe https://vibetribe.apps.breezedeploy.dev/api/mcp`. Start `claude`, run `/mcp` → **vibetribe** → **Authenticate**, sign in as **`demo`** in the browser window that opens, **Allow**. (Doing this before the demo saves 30 s; it is still the real OAuth flow.)
5. **Browser tabs** (window A = `demo`, window B = `admin`, separate profiles or one incognito):
   - A1 `/` (2D map) · A2 `/dashboard` · A3 `/dashboard/upload`
   - B1 `/admin` · B2 `/` (to watch the construction animation)
   - Phone: open the camera app ready to scan, or have `/p/dollarvibeclub` bookmarked.
6. Keep a terminal with the Route 2 one-liner ready (`export VT=vt_live_…` from Console → Build → API key → Create key, signed in as `demo`).
7. Sound on (the curator queue chimes on new submissions). Close Slack / notifications.

---

## The script (3:00)

### 0:00 — (a) The city, in 3D (30 s)
- A1 `/`: "This is Vibe Tribe: a business district where every business gets a building." Drag to pan, scroll to zoom.
- Bottom-right **3D** button (*Try the 3D city*) → fly over: drag to orbit, scroll to zoom, **hover a building** (it lights up with its name).
- **Moon / sun** button → switch night ↔ day: windows and signs light up at night.
- Fallback: if 3D is slow on the demo laptop, stay in 2D (`?engine=2d`); everything else works the same.

### 0:30 — (b) Route 1 live: an agent builds the room over MCP (50 s)
- Terminal (Claude Code, already authenticated as `demo`):
  > *Import my brand from https://example.com and build my Vibe Tribe room with a kit. Show me the preview, then submit it for review.*
- Claude calls `import_brand` → `list_room_kits` → `create_room_from_kit` → `preview_room` (shows the **preview image**) → `submit_for_review`. Say: "Every route ends as a **private draft**, only the owner and curators can see it."
- Use the member's own site if you have one; otherwise any public brand site you're allowed to show. The import proposes colours, logo, building and kit; the agent asks before saving.
- Fallback: if the agent is slow, cut to (c) and approve **judge2's prepared draft** instead.

### 1:20 — (c) Admin approval → live construction (25 s)
- Window B1 `/admin`: the submission arrived with a chime. Pick a plot on the mini map → **Approve**.
- Window B2 / A1 (map): the lot pulses, a blueprint + scaffolding draws in and the building rises (**live construction**), toast **"New neighbour moved in: <name>"** with **Visit**.

### 1:45 — (d) Routes 2 and 3, quickly (25 s)
- **Route 2 — API key** (terminal):
  ```sh
  curl -s -X POST https://vibetribe.apps.breezedeploy.dev/api/v1/drafts -H "Authorization: Bearer $VT" -H "Content-Type: application/json" \
    -d '{"kit":"auto","profile":{"name":"Demo Studio","tagline":"A demo room built over the REST API","ownerName":"Demo","category":"Design studio","country":"Belgium","story":"Built live during the Vibe Tribe demo.","cta":{"label":"Say hello","url":"https://example.com"}}}'
  ```
  → `{"draft":{"versionId":"ver_…","status":"draft"…}}` (a new private version of the same room).
- **Route 3 — PDF + PNG**: tab A3 `/dashboard/upload` → **Download the PDF brief** (10-page room brief for any image agent) → drop a **512×512 transparent PNG** + profile → private draft. Mention the validator rejects opaque PNGs with a clear message.

### 2:10 — (e) The brand's building + Space preset (20 s)
- Console → **Building** (`/dashboard/building`): style, floors, facade light, rooftop, sign → preview day/night.
- Space preset: ask the agent *"Apply the launch preset to my space and save it as a draft"* (`apply_space_preset` + `save_space_draft`), or use **Console → Space editor** if it is in the nav. Both go through approval like every edit.

### 2:30 — (f) Share link on a phone (15 s)
- Profile of the new room → **More → Share** → QR. Scan with the phone: `/p/<slug>` opens the profile directly → **close** → the map → tap the room → tap the **mainframe** → the profile again. Touch-friendly everywhere.

### 2:45 — (g) "What makes it ours" (15 s, rapid-fire on the map)
- **Living city**: walking visitors, day/night, votes stack tower floors, new-arrival glow.
- **Brand customisation**: building designer, space presets, kits in brand colours, brand import.
- **Showcase**: profile **Work** tab with live demos, milestones, testimonials, "Hire" button.
- **Connect**: **People here now**, inbox, "Message the owner", teams, private groups.
- **Launches**: DollarVibeClub launch night countdown → fireworks (admin: **Shift+F** on the map previews them).
- **Guided AI tour**: top-left **Guided tour** — a narrated walk through the district.

---

## 60-second fallback version
1. (10 s) `/` → **3D** → hover a building → day/night.
2. (15 s) `/admin` as `admin` → approve **judge2's prepared draft** → construction animation + "New neighbour moved in".
3. (15 s) "Three routes, one contract": show `/dashboard/build` (MCP command + API key) and `/dashboard/upload` (PDF + PNG). Every route ends as a private draft.
4. (10 s) Phone: `/p/dollarvibeclub` → close → map → room → mainframe.
5. (10 s) DollarVibeClub launch countdown → **Shift+F** fireworks → **Guided tour**.

## If something goes wrong
| Problem | Do this |
|---|---|
| First load slow | Cold start: it was idle. Refresh once; keep talking about the brief. |
| MCP auth prompt fails | Use an API key with Claude Code: `claude mcp add --transport http vibetribe https://vibetribe.apps.breezedeploy.dev/api/mcp --header "Authorization: Bearer $VT"` |
| Agent slow / off-track | Skip to the prepared draft (judge2) in `/admin`. |
| 3D stutters | Quality button (A/L/M/H, bottom-right) → **Low**, or `?engine=2d`. |
| Launch already ended | Re-run the demo seed with `{ "launchInMinutes": 5 }`, or Shift+F for a fireworks preview. |
| Phone can't scan | Type `vibetribe.apps.breezedeploy.dev/p/dollarvibeclub`. |

## Checks we ran (5 Dec 2026, live site)
- `npm run judge:e2e -- --base https://vibetribe.apps.breezedeploy.dev` → **21 PASS, 2 SKIP, 0 FAIL** (the two SKIPs are the approval + world check, skipped on a public base by design unless `--approve`). Gates 1 (MCP incl. full OAuth dance), 2 (API key), 3 (PDF), 4 (PNG + opaque rejection), submit, admin sign-in, share link + OG image, browser walk on desktop and phone all PASS.
- `ENGINES=2d,3d BASE_URL=https://vibetribe.apps.breezedeploy.dev ROOM_SLUG=dollarvibeclub npx --prefix e2e playwright test -c e2e/playwright.config.mjs share-link` → **4/4 passed** (desktop + phone × 2D + 3D).
- Demo seed on a local production build: first run creates/moves everything, second run reports `exists` / 0 new for every step. Screens: `docs/screenshots/demo/` (DollarVibeClub poll, guestbook, map with goal 480/1,000 + launch countdown).
- Note: `e2e/connect.spec.mjs` is opt-in (`CONNECT_ROOM`) and local-only; it writes real messages, so it never runs against the live site.
