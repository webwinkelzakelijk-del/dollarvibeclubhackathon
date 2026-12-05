/**
 * THE ROOM TEMPLATE — single source of truth for every route (MCP, API, PDF, PNG)
 * and for the world renderer. Brief p.7-8: one footprint, camera angle and
 * lighting for every room; owners choose textures, furniture and branding.
 *
 * Canvas: 512 x 512 px, transparent background.
 * Floor:  a 2:1 isometric square ("2 pixels across for every 1 pixel up").
 *         Diamond vertices: top (256,256), right (512,384), bottom (256,512), left (0,384).
 * Props:  stand on the floor and may rise up to y = 0. Nothing below the floor diamond.
 * Slab:   the world renderer draws the tile's side walls / tower under the floor.
 *         Room art must NOT draw a slab or thickness under the diamond.
 * Light:  from the upper left. Shadows fall down-right.
 * Mainframe: every room must contain a "mainframe" (a computer/terminal/screen)
 *         that visitors click to open the profile. Its bounding box is declared
 *         separately as { x, y, w, h } in canvas pixels.
 */
export const ROOM_CANVAS = { width: 512, height: 512 } as const;

export const FLOOR = {
  top: { x: 256, y: 256 },
  right: { x: 512, y: 384 },
  bottom: { x: 256, y: 512 },
  left: { x: 0, y: 384 },
} as const;

export const FLOOR_POLYGON = `${FLOOR.top.x},${FLOOR.top.y} ${FLOOR.right.x},${FLOOR.right.y} ${FLOOR.bottom.x},${FLOOR.bottom.y} ${FLOOR.left.x},${FLOOR.left.y}`;

/** Thickness (px, canvas scale) of one slab/tower tile drawn by the renderer. */
export const SLAB_HEIGHT = 28;

/** Brief p.16: every 10 net votes adds a tower tile. Base is always 1. */
export const VOTES_PER_TILE = 10;
export function towerTiles(netVotes: number): number {
  return 1 + Math.max(0, Math.floor(netVotes / VOTES_PER_TILE));
}

export const PALETTE = {
  canvas: "#10151D",
  outline: "#F4F1E9",
  signs: "#F2C06B",
  screens: "#72C6BD",
  shadows: "#566675",
} as const;

/**
 * Look: a premium, brand-neutral business district (not a game). The world supplies neutral
 * plinths; each room is the business's own branded pavilion/storefront in its brand colours.
 */
export const ART_RULES = [
  "Vibe Tribe is a premium business district, not a game: design your room as a branded pavilion or storefront (glass, clean materials, your logo on a sign, your brand colours on accent walls), furnished for your industry.",
  "Keep the world neutral and let your brand be the colour: avoid fantasy terrain, cartoon props or busy backgrounds.",
  "Canvas is exactly 512 x 512 px with a transparent background.",
  "Floor is a 2:1 isometric diamond: top (256,256), right (512,384), bottom (256,512), left (0,384). Floor edges run 2 px across for every 1 px up.",
  "Draw the floor surface (texture/colour) inside the diamond; do not draw slab thickness below it — the world adds that.",
  "Props stand on the floor and may rise up to the top of the canvas. Keep the four floor edges clear so neighbouring rooms line up.",
  "Light comes from the upper left; shadows fall down and to the right.",
  "Include a mainframe: a computer, terminal or screen visitors tap to meet the owner. Declare its bounding box.",
  "Outlines in #F4F1E9 on dark fills read best on the #10151D world canvas. Signs #F2C06B, active screens #72C6BD, shadows #566675.",
  "Animation is welcome in SVG: CSS @keyframes or SMIL inside the SVG (e.g. a pulsing ON AIR sign, a signal running across a screen).",
  "SVG only: no <script>, no event handlers, no external URLs, no <foreignObject>. Embedded fonts/images must be data: URIs.",
  "PNG route: export the same 512 x 512 canvas as a transparent PNG (RGBA).",
] as const;

/**
 * Square-grid world. Tribe Center plaza occupies cells (0,0),(1,0),(0,1),(1,1).
 * Isometric projection: screenX = (x - y) * TILE_W/2, screenY = (x + y) * TILE_H/2.
 */
export const PLAZA_CELLS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];
