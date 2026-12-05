/**
 * 3D CITY CONTRACT (engine=3d). Pure math, no three.js import — shared by the host (Lane C),
 * the scene (Lane K) and the Blender kit (Lane E).
 *
 * The 3D city is drawn by three.js on a <canvas> UNDER the existing DOM world stage.
 * An ORTHOGRAPHIC camera at true 2:1 dimetric (elevation 30°, yaw 45°) projects the ground
 * plane with exactly the same affine mapping as src/lib/iso.ts, so every DOM overlay
 * (labels, plugin TileOverlays, avatars, HUD) stays pixel-aligned with the 3D buildings.
 *
 * WORLD UNITS (three.js, Y up):
 *   1 unit = 1 cell. Cell (gx, gy) covers X ∈ [gx, gx+1], Z ∈ [gy, gy+1] on the ground (Y = 0).
 *   The cell's TOP diamond vertex (iso.ts cellTop) is the 3D point (gx, 0, gy).
 *   The plaza is cells (0,0)–(1,1).
 * CAMERA: looks from +X+Z toward −X−Z, elevation 30°. Screen-right = (+X, −Z)/√2.
 * SCALE: at camera zoom 1, one world unit along X spans 128√2 ≈ 181.02 px horizontally
 *   (so cellTop(1,0) − cellTop(0,0) = (+128, +64) px, exactly like iso.ts with TILE_W = 256).
 *   A vertical unit (Y) spans cos(30°)·PPU ≈ 156.77 px on screen.
 */
import { TILE_W } from "./iso";

export const ELEVATION_DEG = 30;
export const YAW_DEG = 45;
/** Screen px per world unit (horizontal ground axis) at zoom 1. */
export const PPU = (TILE_W / 2) * Math.SQRT2;
/** Screen px per world unit of HEIGHT at zoom 1. */
export const PPU_Y = PPU * Math.cos((ELEVATION_DEG * Math.PI) / 180);

/** Building-kit conventions (Lane E exports to these). */
export const KIT = {
  /** Building block footprint: centred square inset in the cell (leaves a street band). */
  blockSize: 0.76,
  groundFloorHeight: 0.22,
  floorHeight: 0.16,
  /** glTF material names the scene recognises and re-tints / re-textures at runtime. */
  materials: {
    brandPrimary: "Brand_Primary",
    brandAccent: "Brand_Accent",
    brandLed: "LED_Brand", // emissive strips, colour = brand.primary
    windowsNight: "Windows_Lit", // emissive, intensity follows daylight
    glass: "Glass",
    sign: "Sign_Face", // UV-mapped quad: runtime CanvasTexture with signText
    logo: "Logo_Face", // UV-mapped quad: runtime texture from brand.logo
    billboard: "Billboard_Face",
  },
  /** Node-name conventions inside public/city3d/kit.glb. */
  nodes: {
    ground: (style: string) => `${style}__ground`,
    floor: (style: string) => `${style}__floor`,
    roof: (roof: string) => `roof__${roof}`,
  },
} as const;

/** Ground-plane point (world units) -> world px in the DOM stage (same space as iso.ts). */
export function worldToStagePx(x: number, y: number, z: number): { x: number; y: number } {
  return { x: ((x - z) * TILE_W) / 2, y: ((x + z) * TILE_W) / 4 - y * PPU_Y };
}

/**
 * Orthographic frustum for a DOM camera state, so three.js matches the DOM stage exactly.
 * `camX/camY` = the world-px point at the viewport centre (the DOM stage's camera),
 * `zoom` = DOM zoom, `w/h` = viewport CSS px.
 * Returns the frustum half-extents in world units and the 3D look-at point on the ground.
 */
export function orthoForDomCamera(camX: number, camY: number, zoom: number, w: number, h: number) {
  // Invert the ground mapping (y = 0): px -> (x, z).
  const a = camX / (TILE_W / 2); // = x - z
  const b = camY / (TILE_W / 4); // = x + z
  const target = { x: (a + b) / 2, y: 0, z: (b - a) / 2 };
  // Ortho camera units: the screen-horizontal axis spans PPU px per unit, screen-vertical too
  // (an orthographic camera's frustum is measured in its own view plane, 1 unit = PPU px).
  const halfW = w / 2 / (PPU * zoom);
  const halfH = h / 2 / (PPU * zoom);
  const el = (ELEVATION_DEG * Math.PI) / 180;
  const dist = 50;
  const dir = { x: Math.cos(el) / Math.SQRT2, y: Math.sin(el), z: Math.cos(el) / Math.SQRT2 };
  const position = { x: target.x + dir.x * dist, y: target.y + dir.y * dist, z: target.z + dir.z * dist };
  return { left: -halfW, right: halfW, top: halfH, bottom: -halfH, position, target, near: 0.1, far: 200 };
}
