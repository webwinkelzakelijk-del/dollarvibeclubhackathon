# Game layer (Lane F) — controls & how it works

The world is a place you walk around in, together with everyone online, collecting passport stamps.
Everything lives in `src/features/game/**`, plugged into the host through `src/extensions/game.tsx`
(`ActorsLayer`, `TileOverlay`, `ScreenOverlay`, `Hud` docked bottom-right).

## Controls

| Action | Desktop | Phone / touch |
|---|---|---|
| Walk | Click empty plaza floor, double-click any walkable tile, or **W A S D / arrow keys** | Tap the plaza floor |
| Walk anywhere | Toggle **Walk mode** (walker icon): every click on a tile walks there; rooms then open with **E** | Walk mode also shows a **joystick** (bottom-left) |
| Enter a room | Click it (the host enters it, your avatar walks in) — or stand on its tile and press **E** / tap “Enter <name>” | Tap it, or tap the prompt |
| Meet the owner | Walk to the room's screen, press **E** / tap “Meet the owner” | Tap the prompt |
| Emotes | Keys **1–5** (wave, heart, fire, clap, party) or the hand button (radial picker) | Hand button |
| Avatar | Face button: colour + 8 hats (saved in this browser) | same |
| Camera follow | Target button (off by default, so drag-to-pan/zoom behave normally) | same |
| Time of day | Sun/moon clock: scrub 0–24h, “Play a day”, “Back to live” | same |
| Passport | Gold **Tribe Passport** button | same (bottom sheet) |
| Minimap | Bottom-right; click to pan; × to collapse (collapsed by default on phones) | same |

Hint shown once (dismissible): *“Click the plaza or double-click anywhere to walk · WASD/arrows · E enter · 1–5 emotes · Walk mode: every click walks.”*

### Why walking does not break pan / tap-to-enter
- Drags (> 8 px or > 700 ms) never walk.
- Default mode only walks on **plaza** clicks, double-clicks, or clicks inside the room you are in. A single tap on a room is left to the host
  (tap-to-enter); when the host's `enteredSlug` changes, the avatar walks to that room's screen.
- **Walk mode** intercepts clicks on the world in the capture phase (`stopPropagation`) so taps walk instead of entering;
  links, inputs, `[data-allow-click]` and small (< 140 px) buttons inside the world still work.
  ⚠ Host requirement: tap-to-enter must run on `click` (not `pointerup`) for walk mode to suppress it.

## Multiplayer
- `POST /api/game/presence` `{clientId, look, x, y, facing, moving, emote, hello?, leave?}` → `broadcast("game.avatar", {...,name,userId,ts})`.
  Sent ~4/s while moving, once on stop, heartbeat every 10 s, `hello` on join (others answer with their position), `leave` via `sendBeacon` on pagehide.
  The server sets the name (display name when signed in, `Guest 1234` otherwise) — clients cannot spoof names.
- Clients interpolate remote avatars and drop ones silent > 30 s. Nothing is stored server-side.
- `chat.message` events (`{ roomSlug, clientId, name, text }`, optional `userId`) show a 5 s speech bubble over that avatar.
  The client id lives in `localStorage["vt_client_id"]` — Lane J can read it to tag chat messages.
- Positions are continuous cell coordinates (world = `cellTop(x, y)`); A* runs over walkable cells (plaza + live rooms).

## Ambient residents
When fewer than 6 humans are online, up to 4 **RESIDENT**-tagged NPCs (dashed name tag, labelled with their room's name)
stroll between their room's screen and the plaza and wave. Their movement is a pure function of wall-clock time
(`npc.ts`), so every client sees the same residents in the same places without server state. They are never counted in “N here”.

## Day / night
Follows the viewer's local time (dawn 05–07, day, dusk 17–20, night). Night = deep-blue multiply tint, twinkling stars, a moon;
room interiors and screens glow (TileOverlay), plaza lamps light up at dusk. All CSS/SVG, transform/opacity only, and
`prefers-reduced-motion` disables twinkle, bob, walk cycle and pulses.

## Tribe Passport
- Stamp when you enter a room or open its profile. Toast + stamp-slam animation; badge toasts at 3 **Explorer**, 5 **Regular**,
  10 **Tribe Elder**, all rooms **Tribe Legend**.
- Guests: `localStorage["vt_passport"]`; signed in: table `game_passport_stamps` (migration `game-0001_passport`);
  guest stamps are merged on sign-in (`POST /api/game/passport {slugs}`; `GET` lists).
- “Next unstamped room →” flies the camera to the nearest unstamped room and highlights it.
- MCP tool `tribe_passport` (src/extensions/mcp/game.ts): stamps, badges and suggested rooms for the member's agent.

## Dev harness
`/dev/game` — a stand-in world host (pan/zoom/pinch, rooms, SSE) used to build and screenshot the layer. Screenshots in `docs/game-shots/`.
