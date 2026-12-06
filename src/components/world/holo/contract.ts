/**
 * HOLO WORLD HOST — mount contract (H-5 owns this file; lanes: message H-5 to change it).
 *
 * The host (src/components/world/holo/HoloWorld.tsx) mounts, in this order:
 *   1. H-1 boot screen  -> H-1 how-to cards  -> map (skipped on /p/<slug>; short version for returning visitors; ?boot=1 forces)
 *   2. H-2 map engine   `createHoloMap(canvas, opts)` from "@/features/holo/map"
 *   3. H-3 blocks layer `mountBlocks(map.layer("blocks"), opts)` from "@/features/holo/blocks" (BlocksOptions / BlocksHandle
 *      as published in src/features/holo/blocks/types.ts)
 *   4. H-1 HUD around it (DOM, `<HoloHud {...HudProps} />` from "@/features/holo/ui/hud")
 *   5. the existing ProfilePanel (role=dialog "… profile"), votes, SSE world events, toasts — host-owned.
 *
 * Input: the MAP owns drag / wheel / pinch on the canvas (camera controller). The HOST listens to the same canvas
 * for pointermove (hover -> blocks.pick) and for click-without-drag (blocks.click (mainframe) -> blocks.pick -> focus),
 * so the map must not stopPropagation / preventDefault `click`. A press that moved > 6 px is a drag, never a click.
 *
 * Nothing in this file imports three.js at runtime (types only).
 */
import type * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";

export type P3 = { x: number; y: number; z: number };
/** device tier 0 (potato) … 4 (ultra) — same order as src/features/terrace/perf/tiers TIER_ORDER */
export type Tier = 0 | 1 | 2 | 3 | 4;

/** What the HUD needs from the camera (zoom factor, km scale, compass). Emitted at most once per frame, and once
 *  more ~140 ms after motion stops with `settled: true` (React state is only committed on settled). */
export type HoloCameraState = {
  /** 1 = default overview; > 1 zoomed in */
  zoom: number;
  /** world metres per CSS px at the screen centre (km scale bar) */
  metresPerPx: number;
  /** compass heading in degrees (0 = north up) */
  heading: number;
  /** 0 = top-down … 1 = full 3/4 tilt */
  tilt: number;
  /** world point under the screen centre */
  target: P3;
  settled: boolean;
};

export type CameraHooks = {
  flyTo: (target: P3, opts?: { distance?: number; tilt?: number; ms?: number }) => Promise<void>;
  getState: () => unknown;
  setState: (state: unknown, opts?: { ms?: number }) => Promise<void>;
  setInputLocked?: (locked: boolean) => void;
};

export type HoloMapOptions = {
  rooms: LiveRoom[];
  tier: Tier;
  reducedMotion: boolean;
  /** css px */
  width: number;
  height: number;
  /** start the camera already centred on this room (share link /p/<slug>), no entry reveal */
  startAt?: P3 | null;
};

/** H-2: `export function createHoloMap(canvas, opts): HoloMap | Promise<HoloMap>` from "@/features/holo/map". */
export type HoloMap = {
  THREE: typeof THREE;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  /** the camera currently drawn with */
  camera: () => THREE.Camera;
  /** an empty group already in the scene for a lane's layer ("blocks" for H-3) */
  layer: (name: string) => THREE.Group;
  requestRender: () => void;
  setAnimating: (on: boolean) => void;
  onFrame: (cb: (dt: number, t: number) => void) => () => void;
  /** every drawn frame, for the fps governor: rAF time, and whether it was a full-rate (not ambient-capped) frame */
  onDrawn?: (cb: (t: number, fullRate: boolean) => void) => () => void;
  timeUniform: { value: number };
  /** grid cell (room.x, room.y) -> world point on the ground; and the cell size in world units */
  cellToWorld: (x: number, y: number) => P3;
  cellSize: number;
  groundY?: (x: number, z: number) => number;
  camera3: CameraHooks;
  onCamera: (cb: (s: HoloCameraState) => void) => () => void;
  /** play the tile reveal (entry) and resolve when done; resolves immediately with reduced motion */
  /** fromHome: the camera stays at the home view and the core tiles are complete at once (the CRT intro match-cuts
   *  onto it), outer tiles finish over `ms` (C-2, default 500); still marks holo:revealed */
  reveal: (opts?: { fromHome?: boolean; ms?: number }) => Promise<void>;
  /** zoom buttons in the HUD (+1 / -1 steps), and "recentre" */
  zoomBy?: (steps: number) => void;
  home?: () => void;
  /** H-2 RGB kinetic transition: radial > 0 fly-in, < 0 pull-out (no-op on low tiers / reduced motion) */
  kineticPulse?: (strength?: number, duration?: number, radial?: number) => void;
  /** C-6: hold rendering while the boot / home screen cover the map (the first frame still draws, to warm shaders) */
  setPaused?: (on: boolean) => void;
  /** H-TV: the home TV presents the map through its glass (engine.ts HoloMapExtra.setPresenter) */
  setPresenter?: (fn: ((renderer: THREE.WebGLRenderer, tex: THREE.Texture, dt: number, t: number) => void) | null) => void;
  /** H-TV: film grain in the map's output pass (tiers 2+); the CSS grain steps aside while it is on */
  setGrain?: (on: boolean) => void;
  /** H-TV: aim the camera without a flight (eased, or instant) */
  aimCamera?: (x: number, z: number, dist: number, heading: number, instant?: boolean) => void;
  /**
   * Descent mode (after the home's district dive): while the camera is above `above` m (the cloud layer), wheel-DOWN /
   * swipe-UP descend toward the home view. Ends by itself below that altitude (glides on to home zoom) or on any
   * drag / pinch / + - / double-click / flight; then the normal wheel mapping returns. No-op if already below.
   */
  setDescent?: (on: boolean, above?: number) => void;
  /** descent mode on / off (for the host's 'SCROLL TO DESCEND' hint) */
  onDescent?: (cb: (on: boolean) => void) => () => void;
  /** minimap (round 2): a canvas the HUD can draw, plus world->minimap uv */
  minimap?: () => HTMLCanvasElement | null;
  setSize: (w: number, h: number) => void;
  setTier: (t: Tier) => void;
  /** perf probes (window.__vt3d) */
  stats: { frames: number; drawCalls: number; triangles: number; /** CPU ms spent in render() so far */ totalMs?: number };
  dispose: () => void;
};

/** H-1: props the host passes to `<HoloHud />` (DOM only, absolutely positioned over the canvas). */
export type HudProps = {
  rooms: LiveRoom[];
  camera: HoloCameraState | null;
  soundOn: boolean;
  onSound: (on: boolean) => void;
  onZoom: (steps: number) => void;
  onHome: () => void;
  onOpenRoom: (slug: string) => void;
  /** categories / filters -> the host dims the rest (blocks.highlight) */
  onHighlight: (slugs: string[] | null) => void;
  minimap: HTMLCanvasElement | null;
  /** a room view is open (the HUD hides its map-only parts) */
  inRoom: boolean;
};

/** H-1: `<HoloBoot onDone short />` and `<HoloHowTo onEnter />`, both full-screen over the map. */
/** rooms: the live blocks, so the CRT intro can plot the real city and match-cut onto the 3D home view (C-1) */
export type BootProps = { short: boolean; progress: number; onDone: () => void; rooms?: LiveRoom[] };
/** onTour (F-3): optional "Take the tour" button ("Start here") — enters the map and starts the guided city tour */
export type HowToProps = { onEnter: () => void; onTour?: () => void };

/** H-3: the part of BlocksHandle (src/features/holo/blocks/types.ts) the host uses. H-3's handle must satisfy it. */
export type HostBlocks = {
  update: (rooms: LiveRoom[]) => void;
  hover: (slug: string | null) => void;
  /** NDC -> slug, "__hub" for the Tribe Center, or null */
  pick: (ndcX: number, ndcY: number) => string | null;
  construct: (slugOrRoom: string | LiveRoom) => number;
  grow: (slug: string, floors: number) => void;
  /** C-3 room transition (src/features/holo/room): instant = share link, open directly inside the room */
  focus: (slug: string | null, opts?: { instant?: boolean }) => Promise<void>;
  readonly focused: string | null;
  click: (ndcX: number, ndcY: number) => boolean;
  labelAnchor: (slug: string) => { x: number; y: number } | null;
  info: (slug: string) => { slug: string; base: P3; top: P3; gold: boolean; floors: number } | null;
  highlight: (slugs: string[] | null) => void;
  setTier?: (tier: Tier) => void;
  /** CSS px rect of the open room view's mainframe (the host puts the real DOM hotspot button there) */
  mainframeAnchor?: () => { x: number; y: number; width: number; height: number } | null;
  dispose: () => void;
};

/** the subset of BlocksOptions the host passes (H-3's BlocksOptions must accept it) */
export type HostBlocksOptions = {
  rooms: LiveRoom[];
  tier: Tier;
  camera: () => THREE.Camera;
  requestRender: () => void;
  setAnimating: (on: boolean) => void;
  onFrame: (cb: (dt: number, t: number) => void) => () => void;
  timeUniform: { value: number };
  cellToWorld: (x: number, y: number) => P3;
  cellSize: number;
  groundY?: (x: number, z: number) => number;
  camera3: CameraHooks;
  viewport: () => { width: number; height: number };
  onHover?: (slug: string | null) => void;
  onOpenProfile: (slug: string) => void;
  onRoomView: (slug: string | null) => void;
};
