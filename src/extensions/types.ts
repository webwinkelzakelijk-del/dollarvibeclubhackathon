import type { ComponentType } from "react";
import type { LiveRoom } from "@/lib/rooms";
import type { WorldEvent } from "@/lib/events";

/**
 * WORLD EXTENSION CONTRACT
 * ------------------------
 * The world renderer (Lane C) is the HOST. Feature lanes (F–J) are PLUGINS.
 * A plugin exports one `WorldExtension` from its own file in src/extensions/<lane>.tsx;
 * src/extensions/registry.ts already imports every lane file. The host renders every slot.
 * Plugins read world state and drive the camera through `useWorld()` (src/extensions/world-context.ts).
 *
 * World-space slots are rendered INSIDE the camera-transformed stage: position things with
 * the helpers in src/lib/iso.ts (cellTop / cellCenter / roomArtBox / roomCanvasToWorld).
 * Screen-space slots are rendered in a fixed full-viewport layer above the stage.
 */

export type Viewer = {
  id: string;
  username: string;
  displayName: string;
  role: "member" | "admin";
  membershipPaid: boolean;
  agentConnected: boolean;
} | null;

export type CameraState = { x: number; y: number; zoom: number };

export type WorldApi = {
  rooms: LiveRoom[];
  roomBySlug: (slug: string) => LiveRoom | undefined;
  viewer: Viewer;
  /** Refetch /api/world. */
  refresh: () => Promise<void>;

  camera: {
    get: () => CameraState;
    /** Centre the view on a world-space point. */
    panTo: (worldX: number, worldY: number, opts?: { zoom?: number; animate?: boolean }) => void;
    focusCell: (x: number, y: number, opts?: { zoom?: number; animate?: boolean }) => void;
    zoomTo: (zoom: number) => void;
    onChange: (cb: (c: CameraState) => void) => () => void;
    /** Convert a screen (client) point to world space, e.g. for click-to-walk. */
    screenToWorld: (clientX: number, clientY: number) => { x: number; y: number };
  };

  /** Currently entered room ("inside the room" view) and open profile. */
  enteredSlug: string | null;
  profileSlug: string | null;
  enterRoom: (slug: string) => void;
  exitRoom: () => void;
  openProfile: (slug: string, tab?: string) => void;
  closeProfile: () => void;

  /** Single shared SSE connection; subscribe to world events (persisted + ephemeral). */
  onWorldEvent: (cb: (e: WorldEvent) => void) => () => void;
  toast: (message: string, opts?: { tone?: "info" | "success" | "celebrate"; durationMs?: number }) => void;

  /** Rooms the host highlights (e.g. search results, tour stop). Plugins may set it. */
  highlight: (slugs: string[] | null) => void;

  /**
   * Day/night, owned by the host: 0 = full night (concept 17), 1 = full day (concept 16).
   * Follows the viewer's local clock unless overridden (e.g. a demo time scrubber).
   */
  daylight?: number;
  setDaylightOverride?: (value: number | null) => void;

  /**
   * Render quality tier, owned by the host. Auto-detected (navigator.deviceMemory,
   * hardwareConcurrency, saveData, prefers-reduced-motion, a 2 s fps probe) and
   * user-overridable. EVERY plugin must respect it:
   *  - "low":    static sprites only, 1x images, no ambient traffic/particles, no blur/glow filters.
   *  - "medium": 1x images, reduced traffic (≤ 1/3), CSS animations only.
   *  - "high":   2x images, full flying traffic, light trails, particles.
   */
  quality?: "low" | "medium" | "high";

  /** Which renderer draws the city right now: "3d" once the three.js scene is up (engine=3d), else "2d". */
  engine?: "2d" | "3d" | "mall";
};

export type RoomProps = { room: LiveRoom };

export type HudDock = "top-left" | "top-right" | "bottom-left" | "bottom-right" | "bottom-center" | "left" | "right";

export type ProfileTab = { id: string; label: string; Component: ComponentType<RoomProps> };

export type WorldExtension = {
  id: string;
  /** World space, drawn under the rooms (walkways, ground decals, open-lot markers). */
  GroundLayer?: ComponentType;
  /** World space, once per live room, above its art (countdown, NEW glow, flags, guestbook sign). */
  TileOverlay?: ComponentType<RoomProps>;
  /** World space, above rooms (avatars / walking visitors). */
  ActorsLayer?: ComponentType;
  /** World space, above everything in the world (fireworks, weather). */
  SkyLayer?: ComponentType;
  /** Screen space, full viewport, pointer-events: none by default (day/night tint, vignette). */
  ScreenOverlay?: ComponentType;
  /** Screen space UI docked by the host (buttons, panels, minimap, search). */
  Hud?: ComponentType;
  hudDock?: HudDock;
  /** Extra tabs in the public profile (after the host's own tabs). */
  profileTabs?: ProfileTab[];
  /** Extra buttons in the profile action row (Follow, Bookmark, Donate, ...). */
  ProfileActions?: ComponentType<RoomProps>;
  /**
   * CITY MODE. If an extension provides RoomExterior, the host draws it on the map INSTEAD of the
   * room art (the brand's building on its plot, world space, positioned by the host at the cell
   * like a room: container = roomArtBox(x, y), 256x256 world px, building may overflow upward).
   * The room art is then only shown as the INTERIOR when the room is entered.
   * `zoom` lets the exterior pick a level of detail.
   */
  RoomExterior?: ComponentType<RoomProps & { zoom: number; hovered: boolean; selected: boolean }>;
  /** World space, between ground and buildings: streets, sidewalks, cars, water (city mode). */
  StreetLayer?: ComponentType;
  /**
   * Drawn by the host OVER the room interior (the room art) while a room is entered, in the
   * same box as the art (512-canvas coordinates map to the box). Used for the brand's
   * interactive hotspots (products, links, videos, lead forms) from profile.space.hotspots.
   */
  InteriorOverlay?: ComponentType<RoomProps & { box: { left: number; top: number; width: number; height: number } }>;
};

/**
 * MCP tool contributions. Lane A's MCP server registers every tool in MCP_TOOL_EXTENSIONS
 * (src/extensions/mcp-registry.ts) so members' agents can use features too
 * (e.g. schedule_launch, post_update).
 */
export type McpToolExtension = {
  name: string;
  description: string;
  /** zod raw shape (Record<string, ZodType>) for the tool's arguments. */
  inputShape: Record<string, unknown>;
  handler: (ctx: { user: import("@/db/schema").User; origin: string }, args: Record<string, unknown>) => Promise<unknown>;
};
