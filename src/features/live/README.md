# R-3 · Realtime brand space (`@/features/live`)

Presence, room chat, emoji reactions, typing, join/leave toasts, voice/video/screen share (WebRTC mesh), access
control (OPEN / RING TO ENTER / LOCKED), the DOORBELL with owner pop-ups anywhere on the site, kick / block / end
meeting, co-owners. No new dependencies (plain `RTCPeerConnection`, WebAudio chime), no extra server.

## Mount points

| Where | What |
|---|---|
| root layout | `<LiveInboxMount />` (lazy): owner / co-owner pop-up "NAME is at the door of BRAND" → LET IN / DECLINE, optional desktop notification |
| C-3 first room view (holo host) | `<RoomDoor slug onEnter? />` (lazy): OPEN → Step inside · RING → Ring the bell → waiting → admitted / declined / no answer · LOCKED → notice · hosts get the switch. Phones: one chip that opens the panel |
| R-1 walk-in space | `<LiveSpace slug onLeave hideTiles? />` over the 3D view: joins, presence, chat, reactions, call dock, tile grid + meeting screen, host controls |
| `/live/<slug>` | standalone door → 2D floor + `LiveSpace` (fallback for STEP INSIDE and the e2e). `?enter=1` skips the door |
| `/dashboard/live` | access, audio/video policy, co-owner / admin list (owner edits), block list |

`RoomDoor`'s STEP INSIDE defaults to `/live/<slug>?enter=1`; pass R-1's enter function as `onEnter` once the 3D space is mounted.

## For R-1 (3D space) — no React, no per-frame allocations

```ts
import { setLocalPose, stepRemotes, remotes, getLive, subscribeLive, liveMeetingVideo, onMeetingChange, mesh } from "@/features/live";
setLocalPose(x, z, yaw, "walk");          // every frame is fine: sent ~5 Hz, only when it changed
stepRemotes(dt);                          // exponential easing towards the last pose
for (const r of remotes.values()) …       // {pid, x, z, r, anim, seen}; newcomers stand at spawnOf(pid) (z = 3..6, the entrance side)
getLive().space?.roster                   // Participant[]: name, avatar {color, initials, kind}, host, member, media {mic, cam, screen}
getLive().floaters                        // emoji reactions {pid, e, at} -> float them above the avatar
const v = liveMeetingVideo();             // muted inline <video> = current screen share -> new THREE.VideoTexture(v)
onMeetingChange((video, who) => …)        // show/hide the meeting screen (video null = nobody shares)
mesh.streamsOf(p).cam                     // a participant's camera MediaStream (in-world video bubble)
```
Units are metres on the space floor (x right, z towards the entrance); spatial volume uses the same distances.

## Server

- `src/app/api/live/[action]` (one router, JSON), `src/app/api/live/stream` (SSE, `event: live`).
- Fan-out: the existing Postgres LISTEN/NOTIFY channel + in-process bus (`src/lib/events.ts`). Every live event has an
  audience (`room` / `to` pid / `mgr` room / `ring`); only `/api/live/stream` delivers it, filtered per connection.
  `/api/events` (public world stream) drops every `live.*` type, so chat, guest names and SDP never leak.
- Persisted events (`live_events`, bigserial id) are replayed via Last-Event-ID for 5 minutes; poses, typing and
  reactions are NOTIFY-only. Payloads over NOTIFY's limit travel as a pointer resolved once per instance.
- Tables (`src/db/lane-migrations/live.ts`): `live_settings`, `live_coowners`, `live_presence`, `live_chat`,
  `live_rings`, `live_blocks`, `live_events`. Default access = R-2's brand space spec `space.room.door` (owner-set,
  admin-reviewed), else OPEN; the live OPEN / RING / LOCKED toggle overrides it at runtime. The door shows `space.room.welcome`.
- Auth: participant token `pid.secret` (hashed in `live_presence`). Guests join open rooms with a display name;
  signed-in members appear with their profile name + `@username`. Hosts = owner + co-owners/admins (+ site admins
  for moderation; site admins don't get pop-ups unless they co-own the room).

## Limits + abuse

Chat 5 / 10 s and 30 / min per person, 60 / min per network; profanity masked, control chars stripped, rendered as
text (never HTML). Rings 3 / 2 min per browser, 12 / 10 min per network, 40 / 10 min per room; one pending ring per
browser; rings expire after 60 s; an admit pass lasts 2 h (ends with a kick or "end meeting"). Kick = out for 10 min;
block = until unblocked (by browser and account). Poses ≤ 7 / s, signals 200 / 10 s, reactions 8 / 10 s.
60 people per space, 8 on the call (`MEDIA_CAP`); more people can still chat. Personal "Hide" (mute + hide video +
chat for me only) is stored in this browser.

## Privacy

Mic and camera are OFF by default and nothing is captured until the person joins the call (consent panel) and then
switches a device on (the browser's own permission prompt follows). Camera off stops the device. Screen share uses
`getDisplayMedia` (browser picker). No recording anywhere: media is peer-to-peer and never reaches our server.
Remote audio only plays after the local person joined the call (no autoplay). Hosts can make audio/video hosts-only.

## TURN (known limitation)

Calls use public STUN (`stun.l.google.com`, `stun.cloudflare.com`). Behind strict / symmetric NATs and many corporate
networks, peer-to-peer fails without a TURN relay; chat, presence and the doorbell still work. Add one with env:

```
LIVE_TURN_URLS=turn:turn.example.com:3478,turns:turn.example.com:5349
LIVE_TURN_USERNAME=…
LIVE_TURN_CREDENTIAL=…
LIVE_STUN_URLS=stun:stun.l.google.com:19302   # optional override
```
(e.g. a coturn container or a hosted TURN service). The mesh is meant for small groups (≤ 8); larger calls would need an SFU.

## Tests + screens

`BASE_URL=http://localhost:3403 LIVE_ROOM=vestige npx --prefix e2e playwright test -c e2e/playwright.config.mjs live --project desktop-1440x900`
— two browser contexts (+ a third): ring → owner pop-up on the dashboard → let in → chat both ways (typing, XSS as
text) → both see each other → call with fake camera + fake screen share shown on the meeting screen → LOCK keeps a
third visitor out (UI + API 423) → kick. Opt-in (changes the room's access + co-owners), never run against prod.
`node e2e/live-room-shots.mjs`: the door on C-3's room view (desktop + 390 px) + the judge path with the door mounted.
Screens: `docs/live/`.
