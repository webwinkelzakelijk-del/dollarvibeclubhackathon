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
  /** the camera the scene is drawn with: the ortho overview camera, or the store-view perspective camera */
  readonly camera: THREE.OrthographicCamera | THREE.PerspectiveCamera;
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
  /** "mall" = terrace mall (src/lib/terraces.ts), "grid" = the street city; undefined = the module's default */
  layout?: "grid" | "mall";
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
  /**
   * Where a room's unit is when it is NOT at its grid cell (e.g. the terrace mall: storefronts on terraces).
   * `sign` = world point just above the fascia sign (name pill), `floor` = centre of the unit's floor
   * (the interior view + camera fly-in are moved there). Omit for buildings that stand on their cell.
   */
  anchorOf?: (slug: string) => { sign: { x: number; y: number; z: number }; floor: { x: number; y: number; z: number } } | null;
  /** World-space bounds of everything drawn (fit-to-screen + pan limits); omit to use the cell bounds. */
  bounds?: () => { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } } | null;
  /** terrace mall: the storefront slot of a room (store view camera) */
  slotOf?: (slug: string) => { position: { x: number; y: number; z: number }; facing: "+z" | "+x"; width: number } | null;
  /** terrace mall: the store's door (T-2) */
  doorOf?: (slug: string) => { object: THREE.Object3D; anchor: () => THREE.Vector3; normal: () => THREE.Vector3; setHover: (on: boolean) => void; setPulse: (on: boolean) => void } | null;
  /** World-space box the DEFAULT camera fits (e.g. the plaza + nearest two levels); omit to fit bounds(). */
  frame?: () => { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } } | null;
  /** "mall" = the terrace mall layout (src/lib/terraces.ts): the shell derives anchorOf / bounds from the contract */
  layout?: "grid" | "mall";
  /** terrace mall extras (T-6): the dome entrance for the arrival flow */
  mallExtras?: () => { entrance: import("@/features/terrace/dome").EntranceHandle; readonly busy: boolean; readonly reveal: number; setReveal: (r: number) => void } | null;
  /** click-only scene actions (e.g. a mall "Advertise here" screen); true when handled (the host then skips its hit test) */
  click?: (ndcX: number, ndcY: number) => boolean;
  /** DOM stage px of a building's top (Lane K city) */
  buildingTopStagePx?: (slug: string) => { x: number; y: number } | null;
  dispose: () => void;
};

export type CityModule = {
  mountCity: (ctx: Scene3D, rooms: LiveRoom[], opts?: CityOptions) => CityHandle | Promise<CityHandle>;
};

/** What the shell hands back to the World host. */
export type EngineApi = {
  pick: (ndcX: number, ndcY: number) => string | null;
  /** see CityHandle.click */
  click?: (ndcX: number, ndcY: number) => boolean;
  buildingTopY: (slug: string) => number;
  /** play the city's construction for a new room; resolves to its duration in ms (null if the city has none) */
  construct?: (slug: string) => Promise<number | null>;
  /** see CityHandle.anchorOf / bounds */
  anchorOf?: CityHandle["anchorOf"];
  bounds?: CityHandle["bounds"];
  frame?: CityHandle["frame"];
  /** terrace mall store view (see Engine.storeView / pushIn) */
  storeView?: (slug: string | null, ms?: number) => Promise<boolean>;
  /** store view: hover test on the store's door (glow + ENTER plate); true while the pointer is on it */
  doorHover?: (ndcX: number, ndcY: number) => boolean;
  /** store view: gentle pulse on the door (touch devices) */
  doorPulse?: (on: boolean) => void;
  pushIn?: (slug: string, ms?: number) => Promise<void>;
  /** the dome's entrance (terrace mall): arrival flow */
  entrance?: EntranceApi;
  /** bumps when buildings (heights) change, so labels can re-layout */
  version: number;
};

type P3 = { x: number; y: number; z: number };
/** The dome entrance (src/features/terrace/dome) as the World host drives it for the arrival flow. */
export type EntranceApi = {
  /** 8 world corners of the entrance (gate, LED crown, trailer screen, forecourt): fit the arrival camera */
  corners: () => P3[];
  /** centre of the doors */
  door: () => P3;
  /** just inside the gate (the mall's front corner) */
  inside: () => P3;
  /** NDC hit test on the doors / arch opening */
  pick: (ndcX: number, ndcY: number) => boolean;
  openDoors: (ms?: number) => Promise<void>;
  closeDoors: (ms?: number) => Promise<void>;
  /** 1 = the full portal (outside), 0 = faded so it never covers the plaza (inside) */
  setReveal: (r: number) => void;
  /** hover feedback on the doors (outline glow + steady ENTER plaque) */
  setHover?: (on: boolean) => void;
};
