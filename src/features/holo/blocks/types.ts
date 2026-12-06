/**
 * H-3 — BRANDS ON THE MAP: the contract between the holo map engine (H-2, src/features/holo/map/**)
 * and the brand blocks layer (this folder).
 *
 * The map engine owns the renderer, camera, terrain, roads and the render loop. It hands this layer
 * an empty `layerRoot` (a THREE.Group already in its scene) plus a few loop hooks; this layer fills it
 * with one InstancedMesh of glowing blocks, one InstancedMesh of light pools, the Tribe Center hub
 * and (on demand) the holographic room view.
 *
 * Everything here is optional except `rooms`: with no hooks the layer still draws, it just cannot ask
 * for frames or fly the camera (the dev harness at /dev/holo-blocks supplies all of them).
 */
import type * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";

export type P3 = { x: number; y: number; z: number };

/** Device tier 0 (lowest) … 4 (highest); same scale as src/features/terrace/perf. */
export type Tier = 0 | 1 | 2 | 3 | 4;

/** What the camera controller (H-2) can do for us. Opaque state: we only store and hand it back. */
export type CameraHooks = {
  /** Fly so `target` is centred, at roughly `distance` world units, tilted to a 3/4 view. Resolves on arrival. */
  flyTo: (target: P3, opts?: { distance?: number; tilt?: number; ms?: number }) => Promise<void>;
  /** Snapshot of the exact camera pose (position, target, zoom…). */
  getState: () => unknown;
  /** Restore a snapshot from getState (animated). */
  setState: (state: unknown, opts?: { ms?: number }) => Promise<void>;
  /** Optional: lock user input (pan/zoom) while the room view is open. */
  setInputLocked?: (locked: boolean) => void;
};

export type BlocksOptions = {
  rooms: LiveRoom[];
  tier?: Tier;
  /** the camera the scene is drawn with (picking + label projection) */
  camera: () => THREE.Camera;
  /** ask for one frame (render on demand) */
  requestRender?: () => void;
  /** keep frames coming while something animates; counter semantics (each `true` needs a `false`) */
  setAnimating?: (on: boolean) => void;
  /** every rendered frame: dt (s, clamped) and t (s) */
  onFrame?: (cb: (dt: number, t: number) => void) => () => void;
  /** the engine's shared time uniform; if given our shaders read it instead of owning one */
  timeUniform?: { value: number };
  /** grid cell (room.x, room.y) -> world point on the ground (y = up). Default: CELL units, Tribe Center at 0,0. */
  cellToWorld?: (x: number, y: number) => P3;
  /** world units per grid cell (block footprint scales with it). Default 10. */
  cellSize?: number;
  /** ground height under a point (terrain relief); default 0 */
  groundY?: (x: number, z: number) => number;
  /** slugs drawn in gold (sponsored / premium). Default: the demo sponsors. */
  sponsored?: string[];
  camera3?: CameraHooks;
  /** viewport size in CSS px (label chip / room view placement) */
  viewport?: () => { width: number; height: number };
  /** room hovered (block id = room slug) */
  onHover?: (slug: string | null) => void;
  /** user asked for the full profile (mainframe hotspot) */
  onOpenProfile?: (slug: string) => void;
  /** room view opened / closed (slug or null) */
  onRoomView?: (slug: string | null) => void;
};

export type BlockInfo = {
  slug: string;
  name: string;
  category: string;
  floors: number;
  netVotes: number;
  gold: boolean;
  /** ground centre of the block */
  base: P3;
  /** top centre (incl. vote floors and hover lift) */
  top: P3;
  /** footprint (world x / z size) and body height incl. vote floors (no crown / sign) */
  w: number;
  d: number;
  h: number;
};

export type BlocksHandle = {
  /** new room list (from /api/world or SSE). New slugs appear instantly (use construct() for the animation). */
  update: (rooms: LiveRoom[]) => void;
  /** hover feedback: lift + brighter; null clears */
  hover: (slug: string | null) => void;
  /** NDC (-1..1, y up) -> slug of the block under the pointer, "__hub" for the Tribe Center, or null */
  pick: (ndcX: number, ndcY: number) => string | null;
  /** same as pick but returns the hit distance too (so the engine can merge with its own picks) */
  raycast: (ray: THREE.Ray) => { slug: string; distance: number } | null;
  /** scan-line build from the ground up (room.placed). Resolves to the duration in ms. */
  construct: (slugOrRoom: string | LiveRoom, opts?: { ms?: number; steps?: number }) => number;
  /** animate the block to `floors` (vote growth). */
  grow: (slug: string, floors: number) => void;
  /** fly in and open the holographic room view (null closes it and restores the camera) */
  focus: (slug: string | null) => Promise<void>;
  /** the open room view's slug (or null) */
  readonly focused: string | null;
  /**
   * CSS px rect (viewport coords) of the mainframe pillar in the open room view, or null when no room view is
   * open / it is off-screen. The host puts its real DOM button there (aria-label "Meet the owner of NAME").
   */
  mainframeAnchor: () => { x: number; y: number; width: number; height: number } | null;
  /**
   * The open hologram as CSS px (viewport) rect + reveal 0..1 + the art to show in it. The ROOM ART is a DOM
   * <img> laid exactly over the 3D frame (natural colours, never bloomed): BlocksOverlay renders it.
   * mainframe = the art's mainframe box on the 512 canvas (for the highlight).
   */
  roomPanel: () => {
    rect: { x: number; y: number; width: number; height: number };
    reveal: number;
    closing: boolean;
    artUrl: string;
    name: string;
    mainframe: { x: number; y: number; w: number; h: number };
    mainframeHover: boolean;
  } | null;
  /** NDC hit test on the room view's mainframe pillar (true = handled, profile opened) */
  click: (ndcX: number, ndcY: number) => boolean;
  /** screen-space anchor of a block's top (label chip) in CSS px, or null when off-screen */
  labelAnchor: (slug: string) => { x: number; y: number } | null;
  info: (slug: string) => BlockInfo | null;
  /** the live room behind a block (owner card) */
  room?: (slug: string) => LiveRoom | null;
  /** CSS px screen box of a building (ring cursor snap), null when off-screen / behind the camera */
  screenBox: (slug: string) => { x: number; y: number; width: number; height: number } | null;
  /** every block (room list, minimap dots) */
  all: () => BlockInfo[];
  setSponsored: (slugs: string[]) => void;
  setTier: (tier: Tier) => void;
  /** dim everything except these slugs (filters / search); null = all lit. A new non-empty set also flies to frame it. */
  highlight: (slugs: string[] | null) => void;
  /** C-3 room cut: slice away the top `cut` (0..1) of a building (teal line on the cut, its sign + name hidden); null resets */
  setRoomCut: (slug: string | null, cut: number) => void;
  /** C-2 data streams: light beams with packets rising from these brands (launch = gold, online = teal) */
  setStreams: (list: { slug: string; kind: "online" | "launch" }[]) => void;
  /**
   * After the declutter: is this brand's floating name label / rooftop sign / storefront fascia (not hidden behind
   * another building) on screen right now? (Reused object:
   * read it immediately.) Other layers (flags) avoid only what is actually shown.
   */
  labelShown: (slug: string) => { label: boolean; sign: boolean; fascia: boolean };
  /** fly the camera to a brand's building (search) without entering it */
  flyToBrand: (slug: string) => Promise<void>;
  dispose: () => void;
};
