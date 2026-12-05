/**
 * engine=3d — the contract between the 3D engine SHELL (Lane C, this folder) and the
 * 3D CITY scene module (Lane K, `src/features/city3d/index.ts`).
 *
 * The shell owns the canvas, renderer, orthographic camera (synced to the DOM stage via
 * src/lib/city3d.ts), sky, lights, quality tier, render-on-demand loop and post FX.
 * The scene module fills `ctx.scene` with the city and answers picking queries.
 */
import type * as THREE from "three";
import type { LiveRoom } from "@/lib/rooms";

export type Quality = "low" | "medium" | "high";

export type Scene3D = {
  THREE: typeof THREE;
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  renderer: THREE.WebGLRenderer;
  /** Current tier (low: no traffic, 1x; medium: 1/3 traffic; high: full traffic, bloom, shadows). */
  readonly quality: Quality;
  /** 0 = night (concept 17) … 1 = day (concept 16). */
  readonly daylight: number;
  /** Ask for one frame (render on demand). */
  requestRender: () => void;
  /** Keep the loop running while something animates (counter: every `true` needs a matching `false`). */
  setAnimating: (on: boolean) => void;
  /** Called every rendered frame with dt in seconds (only while frames are produced). */
  onFrame: (cb: (dt: number, t: number) => void) => () => void;
  /** Called when quality or daylight change. */
  onSettings: (cb: (s: { quality: Quality; daylight: number }) => void) => () => void;
  /** 3D world point -> DOM stage world px (for labels / overlays). */
  worldToStagePx: (x: number, y: number, z: number) => { x: number; y: number };
};

export type CityOptions = {
  /** slug of the entered room (its building is hidden / faded), or null. */
  focused?: string | null;
  daylight?: number;
  quality?: Quality;
};

export type CityHandle = {
  update: (rooms: LiveRoom[]) => void;
  /** Normalised device coords (-1..1, y up) -> slug of the building under the pointer, or null. */
  pick: (ndcX: number, ndcY: number) => string | null;
  /** Roof height (world units, Y) of a room's building, incl. vote floors. */
  buildingTopY: (slug: string) => number | null;
  /** Mark / hide the entered room's building (interior is shown by the DOM). */
  focus?: (slug: string | null) => void;
  unfocus?: () => void;
  setDaylight?: (d: number) => void;
  setQuality?: (q: Quality) => void;
  /**
   * Optional live construction for a newly placed room (room.placed). Returns how long it takes (ms) until the
   * building has landed, so the host's "New neighbour moved in" ticker lands with it.
   */
  construct?: (slug: string) => number | void | Promise<number | void>;
  /** Optional hover feedback (lift / glow). */
  hover?: (slug: string | null) => void;
  dispose: () => void;
};

export type CityModule = {
  mountCity: (ctx: Scene3D, rooms: LiveRoom[], opts?: CityOptions) => CityHandle | Promise<CityHandle>;
};

/** What the shell hands back to the World host. */
export type EngineApi = {
  pick: (ndcX: number, ndcY: number) => string | null;
  buildingTopY: (slug: string) => number;
  /** mall: focus a level (floors above fade), null = whole mall */
  setLevel?: (id: string | null) => void;
  /** play the city's construction for a new room; resolves to its duration in ms (null if the city has none) */
  construct?: (slug: string) => Promise<number | null>;
  /** bumps when buildings (heights) change, so labels can re-layout */
  version: number;
};

/* ===================================== MALL (engine=mall) ===================================== */

export type Vec3 = { x: number; y: number; z: number };

/** Mall camera + projection (from src/lib/mall.ts, MALL-1). Same signatures as src/lib/city3d.ts. */
export type MallCamera = {
  /** 3D world point -> DOM stage px (overlays: pills, plugin tile overlays, billboard) */
  worldToStagePx: (x: number, y: number, z: number) => { x: number; y: number };
  /** DOM camera (stage px at the viewport centre + zoom) -> orthographic frustum, position and look-at */
  orthoForDomCamera: (
    camX: number,
    camY: number,
    zoom: number,
    w: number,
    h: number,
  ) => { left: number; right: number; top: number; bottom: number; position: Vec3; target: Vec3; near: number; far: number };
};

export type MallLevel = { id: string; label: string };

/**
 * What MALL-1/MALL-2's `mountMall()` returns. Everything beyond CityHandle is optional so a minimal
 * mall works, but anchors + camera are what make the DOM overlays line up.
 */
export type MallHandle = CityHandle & {
  /** a room's unit: `sign` = where its name pill sits, `floor` = centre of the unit floor (front edge side) */
  anchorOf?: (slug: string) => { sign: Vec3; floor: Vec3 } | null;
  /** the mall's camera/projection (pitch ~35°); default: a generic yaw-45 / pitch-35 ortho */
  camera?: MallCamera;
  /** world-space bounds of the whole mall (for fit-to-screen and pan limits) */
  bounds?: () => { min: Vec3; max: Vec3 };
  /** floors you can float through (G, 1, 2, 3, Tower) */
  levels?: () => MallLevel[];
  /** focus a level: floors above fade to ghosts; null = whole mall */
  setLevel?: (id: string | null) => void;
  /** level of a room's unit */
  levelOf?: (slug: string) => string | null;
  /** world point the camera centres on for a level */
  levelFocus?: (id: string) => Vec3 | null;
  /** brand colours to add to the hi-bit palette (default: rooms' brand.primary) */
  paletteExtra?: () => string[];
  /** the mall's palette (src/features/mall/pixel/palette.ts); default: the brief-derived fallback in hibit.ts */
  palette?: string[];
  /** false = the mall renders its own pixel pipeline (the shell then just renders scene -> canvas at low res) */
  hibit?: boolean;
  /**
   * The mall's own frame (MALL-1's composable post pipeline: shading -> bloom/grade/vignette -> outlines ->
   * quantise -> dither). Called instead of the shell's fallback; the renderer is already sized to the low-res
   * target (width x height) and the canvas is integer-upscaled by CSS.
   */
  render?: (renderer: import("three").WebGLRenderer, scene: import("three").Scene, camera: import("three").OrthographicCamera, size: { width: number; height: number; scale: number }) => void;
  /** called when the low-res size changes */
  setSize?: (width: number, height: number, scale: number) => void;
};

export type MallModule = {
  mountMall: (ctx: Scene3D, rooms: LiveRoom[], opts?: CityOptions) => MallHandle | Promise<MallHandle>;
};
