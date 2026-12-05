# Lane M — Connect ("Connect with people")

Turns visitors into relationships: connection requests, private 1:1 messages (incl. **Message the owner**),
an inbox with an unread badge, room **Team** collaborators, private **groups** with pinned rooms, **People here now**,
and three MCP tools. Everything is one world plugin (`src/extensions/connect.tsx`).

## Where it shows up
| Surface | What |
|---|---|
| Hud (top-right) | `People here now · N` + Inbox icon with unread badge. Panels are lazy chunks (portaled, anchored under the buttons; full-screen sheet on phones). |
| Profile → More | **Message the owner** (guests → sign in), **Connect with …** / Requested / Accept / Connected; owners get **Manage team**. |
| Profile tab `team` | Owner + accepted teammates (name, role, handle). Owners invite / remove / withdraw here. Deep link `/p/<slug>?tab=team`. |
| `/me/inbox` | Same inbox, full page (`?c=<dm id>`, `?group=<id>`, `?tab=requests|groups|team`). |

## Privacy channel (why broadcast pings, not a per-user SSE)
CONTRACTS.md requires one shared EventSource per world page, and fan-out already runs through Postgres
LISTEN/NOTIFY so it works across instances and after scale-to-zero. A second per-user SSE stream would double the
connections per tab on a 0.5 vCPU / 512 MiB container and need its own cross-instance fan-out.

So message content is **never** broadcast. On every DM / read receipt / typing / request / invite the server calls
`broadcast("connect.ping", { to, k, c?, g? })` where:
- `to` = HMAC-SHA256(server secret in `connect_secret`, userId) — an opaque 22-char token. A member learns only
  their own token (`GET /api/connect/summary`, session-authenticated), so other clients can't tell who a ping is for.
- `k` = kind (`dm`, `read`, `typing`, `req`, `friend`, `team`, `group`, `groupmsg`), `c`/`g` = opaque conversation / group ids.
- No text, names or user ids. The recipient's client then fetches through participant-checked APIs.

Typing indicators are ephemeral pings (throttled 1 / 2.5 s per conversation server-side, 1 / 3 s client-side); nothing is stored.

## Performance
- Extension file = three `next/dynamic(..., { ssr:false })` slots. Hud chunk = two buttons; inbox / people panels,
  profile actions and Team tab are separate chunks.
- When closed: one summary fetch (on idle), refreshes only on pings addressed to me, plus a signed-in presence
  heartbeat ≤ every 40 s while the tab is visible (skipped when "hide my online status" is on; `sendBeacon` on leave).
- While a panel / thread is open: re-sync at most every 20 s (fallback) — pings make it instant.
- `useWorld().quality === "low"` disables all connect animations; `prefers-reduced-motion` too. Panels are DOM
  overlays portaled to `<body>`, so they work the same over the 2D map and `?engine=3d`.

## Security
- Every route: `requireUser()` (except `room/[slug]` team list, `summary` and `online`, which return no PII to guests:
  guests get `{signedIn:false}` / a member count). Writes are same-origin checked; responses `no-store`.
- Only the two participants can read/write a conversation (404 otherwise); groups are invisible to non-members.
- New conversations only with connections or room owners ("Message the owner"); groups invite connections only.
- Blocking works both ways (no DMs, requests, invites, online visibility) and ends the connection.
- DB-backed rate limits (no in-memory state): 12 msgs/min, 400/day, 10 new conversations/h, 25 requests/h,
  20 team invites/h, 5 groups/h, 40 group invites/h. Lengths: message 2000, group name 60, about 200, role 40.
- Text is normalised (control, zero-width and bidi-override chars stripped) and always rendered as text.
- No emails anywhere; member search (`/api/connect/users`) is signed-in only and returns handle + display name.

## MCP tools (`src/extensions/mcp/connect.ts`)
| Tool | |
|---|---|
| `list_inbox { unreadOnly?, messagesPerConversation? }` | The member's own inbox: conversations (ids + recent messages), groups, requests, invites, team activity. |
| `reply_message { conversationId? \| username? \| groupId?, text }` | Reply in an **existing** conversation only, and only once the other member has written — agents can't cold-message (anti-spam). Marked "via agent" in the UI. |
| `invite_teammate { username, role? }` | Invite a member to the caller's room team. |

## Data (`src/db/lane-migrations/connect.ts`, typings `src/db/schema-connect.ts`)
`connect_friendships` (one row per pair), `connect_blocks`, `connect_conversations` (+ per-side read markers),
`connect_messages`, `connect_room_team`, `connect_groups`, `connect_group_members`, `connect_group_messages`,
`connect_presence`, `connect_settings`, `connect_secret`.

## API (`src/app/api/connect/**`)
`GET summary` · `GET inbox` · `POST friends {action,username}` · `POST block {username,blocked}` ·
`POST messages {to|roomSlug,text}` · `GET|POST conversations/[id]` · `POST conversations/[id]/read` ·
`POST conversations/[id]/typing` · `POST team {action,…}` · `GET room/[slug]` · `GET|POST groups` ·
`GET|POST groups/[id]` · `POST groups/[id]/messages` · `POST presence` · `GET online` · `GET|POST settings` · `GET users?q=`.

## Proof
`e2e/connect.spec.mjs` — two browsers (tommy = owner of a live room, judge4): People here now → Connect → toast +
badge → Accept → DM both ways (typing indicator, Seen) → group "Our launch squad" (pinned room, both chat) →
teammate invite from the Team tab → Join team → public Team tab → profile actions → `/me/inbox`; then 390 px phone
screens. Screenshots: `docs/screenshots/connect/`.

```
BASE_URL=http://localhost:3113 CONNECT_ROOM=<A's live room slug> npx --prefix e2e playwright test -c e2e/playwright.config.mjs connect --project desktop-1440x900
```

The spec is **opt-in** (skipped unless `CONNECT_ROOM` is set) and targets a **local build**: it needs member A to own a
live room, and it writes real connections, messages, a group and a team invite between two seed accounts. Running it
against the public site would leave that test data visible to judges, so the live judge run (`judge:e2e`) covers only
the share-link spec; the connect flow's live evidence is the API/MCP transcript in `docs/screenshots/connect/`.

## Not changed in the shared core
Room ownership / draft permissions are untouched. The host's anonymous presence ping (`presence.ping`) is reused
for the guest count; signed-in presence is this lane's own heartbeat.
