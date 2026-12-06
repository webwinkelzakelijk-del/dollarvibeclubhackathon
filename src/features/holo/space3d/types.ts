/**
 * R-1 — WALK-IN BRAND SPACE contract (types only, no three.js at runtime: R-2 / R-3 / the DOM overlay import this).
 *
 *   const blocks = withSpace(withRoom(mountBlocks(…), map, …), map, { rooms, onOpenProfile, … })
 *   blocks.enterSpace()            // from the first room view: push through the door into the brand space
 *   blocks.exitSpace()             // back to the first room view (Back / Escape); Escape again -> the city
 *
 * Space-local coordinates are metres: x right, z towards the entrance (front wall at z = +depth/2), y up, the
 * floor at y = 0, the space centred on x = z = 0. Remote avatars (R-3) and seats / zones / slots all use them.
 *
 * R-2 (customisation) calls `applySpec(spec)`; R-3 (realtime) calls `setAvatars`, `setScreenSource`, listens to
 * `on("self" | "zone" | "interact" | …)`. Both can reach the live handle without host plumbing via `spaceBus`
 * (./bus.ts).
 */
import type { LiveRoom } from "@/lib/rooms";

export type SpaceSize = "S" | "M" | "L";
export type SpacePlanTier = "starter" | "pro" | "flagship";
export type ZoneKind = "lobby" | "showcase" | "meeting" | "lounge" | "stage";

/** what an owner can change (R-2 writes it; every field optional, defaults come from the room's profile) */
export type BrandSpaceSpec = {
  /** S / M / L footprint; default from `plan` (starter S, pro M, flagship L) */
  size?: SpaceSize;
  plan?: SpacePlanTier;
  /** zone kinds in layout order (the preset's slots are filled in this order; lobby is always present) */
  zones?: ZoneKind[];
  name?: string;
  /** gold sign text (max 24) */
  sign?: string;
  /** square logo (data URI or same-origin URL) for the brand wall */
  logo?: string;
  /** brand colours (toned into the night palette when rendered) */
  colors?: { primary?: string; accent?: string; floor?: string; wall?: string; strip?: string };
  /** owner media for the screens by slot kind ("lobby", "showcase", "meeting", "stage"), image / text / video URL */
  screens?: Array<{ slot: string; kind: "image" | "text" | "video" | "product"; src?: string; title?: string; body?: string; link?: string }>;
  /** products on the showcase plinths */
  products?: Array<{ id: string; title: string; price?: string; image?: string; link?: string }>;
  /** posters on the showcase walls (titles, optional image) */
  posters?: Array<{ title: string; image?: string; link?: string }>;
  /** furniture variant seeds / toggles */
  plants?: boolean;
  seed?: number;
};

export type SpaceZone = { id: string; kind: ZoneKind; label: string; x0: number; z0: number; x1: number; z1: number };
export type SpaceSeat = { id: string; zone: string; x: number; z: number; /** facing (rad, 0 = +z) */ heading: number; y: number };
export type SpaceSlot = { id: string; zone: string; kind: ZoneKind; label: string; /** world-free metres */ w: number; h: number; x: number; y: number; z: number; /** facing (rad, 0 = +z) */ heading: number };

export type SpaceSpotKind = "screen" | "seat" | "doorbell" | "plinth" | "mainframe" | "exit" | "downloads";
export type SpaceSpot = {
  id: string;
  kind: SpaceSpotKind;
  label: string;
  zone: string;
  /** chip anchor (space-local) */
  at: { x: number; y: number; z: number };
  /** where the avatar walks to before the action */
  stand: { x: number; z: number };
  seat?: string;
  slot?: string;
  product?: { title: string; price?: string; link?: string };
};

/** an avatar (self or remote); x / z space-local metres */
export type SpaceAvatar = {
  id: string;
  name: string;
  /** any hex; rendered toned into the palette */
  color?: string;
  initials?: string;
  x: number;
  z: number;
  /** facing (rad, 0 = +z) */
  heading?: number;
  /** seat id when sitting */
  seat?: string | null;
  speaking?: boolean;
  /** owner / co-owner / admin badge on the name tag */
  role?: "owner" | "admin" | "guest";
};

export type SpaceSelf = { id: string; name: string; color: string; x: number; z: number; heading: number; seat: string | null; zone: string | null; moving: boolean };

export type SpaceEvents = {
  /** entered (slug) / left (null) the space */
  space: (slug: string | null) => void;
  /** self moved (throttled to ~10 Hz while moving, plus once when stopping) */
  self: (s: SpaceSelf) => void;
  /** self entered another zone (null = between zones) */
  zone: (zone: SpaceZone | null) => void;
  /** an interaction point was used (doorbell, sit, screen, plinth, mainframe, exit) */
  interact: (e: { kind: SpaceSpotKind; id: string; zone: string; seat?: string; slot?: string; product?: SpaceSpot["product"] }) => void;
  /** stood up from a seat */
  stand: (seat: string) => void;
};

/** a video / canvas / image source for a screen slot (R-3: shared screen, webcam; R-2: owner media) */
export type ScreenSource = HTMLVideoElement | HTMLCanvasElement | HTMLImageElement | string | null;

export type SpaceApi = {
  enterSpace: (slug?: string, opts?: { instant?: boolean }) => Promise<void>;
  exitSpace: (opts?: { instant?: boolean }) => Promise<void>;
  /** the slug of the brand space we're in (or entering), else null */
  readonly inSpace: string | null;
  /** per-frame data for <SpaceOverlay> (one mutable object), null when no space and no step-inside door */
  spaceFrame: () => SpaceFrame | null;
  /* ---- R-2 */
  applySpec: (spec: BrandSpaceSpec) => void;
  spec: () => BrandSpaceSpec | null;
  /* ---- R-3 */
  setAvatars: (list: SpaceAvatar[]) => void;
  setSelf: (s: { id?: string; name?: string; color?: string }) => void;
  self: () => SpaceSelf | null;
  zones: () => SpaceZone[];
  zoneAt: (x: number, z: number) => SpaceZone | null;
  seats: () => SpaceSeat[];
  screenSlots: () => SpaceSlot[];
  setScreenSource: (slotId: string, src: ScreenSource, opts?: { label?: string; mirror?: boolean }) => void;
  spots: () => SpaceSpot[];
  /** walk the self avatar to a point / a spot (and use it on arrival) */
  walkTo: (x: number, z: number) => boolean;
  useSpot: (id: string) => void;
  sit: (seatId: string) => void;
  stand: () => void;
  /** close the info card / screen view (Escape); false when there was nothing to close */
  dismiss: () => boolean;
  on: <K extends keyof SpaceEvents>(k: K, cb: SpaceEvents[K]) => () => void;
};

/** what the DOM overlay reads every frame */
export type SpaceFrame = {
  /** "room": first room view (show STEP INSIDE), "in" / "out": transition, "inside": walking */
  phase: "room" | "in" | "inside" | "out";
  slug: string;
  room: LiveRoom | null;
  name: string;
  size: SpaceSize;
  /** 0..1 transition progress (in / out) */
  t: number;
  /** css px of the first room's door (step-inside hotspot), ok = on screen */
  door: { x: number; y: number; ok: boolean };
  /** 0..1 portal flash (door iris + fade) */
  flash: number;
  /** current zone label of the self avatar */
  zone: string;
  /** projected name tags (css px); n = live count */
  tags: Array<{ id: string; name: string; initials: string; color: string; x: number; y: number; ok: boolean; self: boolean; speaking: boolean; role: string }>;
  nTags: number;
  /** projected interaction chips; near = within reach of the self avatar */
  spots: Array<{ id: string; kind: SpaceSpotKind; label: string; x: number; y: number; ok: boolean; near: boolean }>;
  nSpots: number;
  /** seated seat id */
  seat: string | null;
  /** a screen being looked at (camera framed on it) */
  viewing: string | null;
  /** an info card after an interaction (product, doorbell, screen); null = none */
  card: { id: string; kind: SpaceSpotKind; title: string; body?: string; price?: string; link?: string } | null;
  /** bumps whenever tags / spots / card change identity (React re-renders only then) */
  rev: number;
};

export type SpaceOptions = {
  rooms: LiveRoom[];
  reducedMotion?: boolean;
  viewport?: () => { width: number; height: number };
  tier?: 0 | 1 | 2 | 3 | 4;
  canvas?: HTMLElement | null;
  onOpenProfile?: (slug: string) => void;
  /** a product / poster link (default: window.open) */
  onOpenUrl?: (url: string) => void;
};
