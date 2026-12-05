# Visitors layer (Lane F, plugin id `game`) — controls & how it works

Vibe Tribe is a business district you can walk through, together with everyone online.
Every visitor is a small, calm silhouette; the brands supply the colour. Code: `src/features/game/**`,
plugged into the host through `src/extensions/game.tsx` (`ActorsLayer`, `TileOverlay`, `ScreenOverlay`, `Hud` docked bottom-right).

## Controls

| Action | Desktop | Phone / touch |
|---|---|---|
| Walk | Click the plaza floor, double-click any walkable tile, or **W A S D / arrow keys** | Tap the plaza floor |
| Visit a place | Click it (the host opens it and you walk to its screen) — or stand on its tile and press **E** / click “Visit <name>” | Tap it |
| Meet the owner | Stand at the screen (gold floor ring) and press **E**, or use the host's “Meet the owner” label | Tap the screen |
| Walk inside a place | Click anywhere inside the place you are in | Tap inside it |
| Reactions | Keys **1–3** (wave, applause, appreciate) or the hand button | Hand button |
| Appearance | Silhouette button: tone (8 neutral tones) + style (coat, suit, dress, casual), saved in this browser | same |
| Camera follows you | Target button (off by default, so drag-to-pan / zoom behave exactly as the host defines) | same |
| Time of day | Clock pill: slider 00:00–24:00, “Preview 24 hours”, “Live” | same |
| Places you've been | Pin button (“3/10”) | bottom sheet |
| Minimap | Bottom-right; click to pan; × to collapse (collapsed by default on phones) | same |

A one-time hint explains this (dismissible, auto-hides after 14 s).

### How walking coexists with the host's pan / tap-to-visit
- Drags (> 8 px or > 700 ms) never walk.
- A single tap on a place is the host's (it enters the place); when `enteredSlug` changes, your silhouette walks to that place's screen.
  The room you were in is captured on `pointerdown`, so the tap that enters a place never also counts as “walk inside it”.
- Walking happens on plaza taps, double-clicks, taps inside the place you're in, and keys. Nothing is intercepted from the host.

## Multiplayer
- `POST /api/game/presence` `{clientId, look:{tone,style}, x, y, facing, moving, emote, hello?, leave?}` → `broadcast("game.avatar", {...,name,userId,ts})`.
  ~4/s while moving, once on stop, heartbeat every 10 s, `hello` on join (others answer with their position), `leave` via `sendBeacon` on pagehide.
  The server sets the display name (account name when signed in, `Guest 1234` otherwise).
- Clients interpolate remote visitors and drop ones silent > 30 s. Nothing is stored server-side (scale-to-zero safe).
- `chat.message` events (`{ roomSlug, clientId, name, text }`, optional `userId`) show a 5 s speech bubble over that visitor.
  The client id is `localStorage["vt_client_id"]`.
- Positions are continuous cell coordinates (world = `cellTop(x, y)`); A* over walkable cells (plaza + live places).
  Visitors stand on raised floors of voted-up towers.

## Residents
When fewer than 6 people are online, up to 4 “<Brand> team” residents stroll between their place's screen and the plaza and wave.
Movement is a pure function of wall-clock time (`npc.ts`), so every client sees the same residents without server state.
They are never counted as people (the host's “N active” is separate).

## Day / night
The host owns the grade (`useWorld().daylight`, `setDaylightOverride`). This layer derives accents from it: stars and a quiet moon
after dusk, warm interior light and a **brand-coloured** screen glow per place. Without a host value it computes daylight from the
viewer's local clock. The time-of-day control calls `setDaylightOverride`. All motion is CSS (transform/opacity) and stills under
`prefers-reduced-motion`.

## Places you've been
- A place is added when you enter it or open its profile; a quiet toast says “Added to places you've been · 3 of 10”.
- The panel shows “Explorer · 3 of 10 visited”, a progress line, visited (with date) and not-yet lists, and
  “Next place to visit →” which flies the camera to the nearest unvisited place and highlights it.
- Guests: `localStorage["vt_passport"]`; members: table `game_passport_stamps` (migration `game-0001_passport`), merged on sign-in
  (`GET /api/game/passport`, `POST {slugs}`).
- MCP tool `tribe_passport` (`src/extensions/mcp/game.ts`): visited places and suggestions for the member's agent.

## Dev harness
`/dev/game` — a stand-in host (pan/zoom/pinch, rooms, SSE, daylight) for isolated work; the screenshots in `docs/game-shots/` are from the real host at `/`.
