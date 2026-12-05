/**
 * Lane K (city) — district layout (pure). Classifies every cell around the live rooms:
 * rooms (buildings), the plaza park, lots for lease (same rule as openSlots), empty blocks
 * (pocket parks), the waterfront ring and open water. Returns batched SVG path strings so the
 * whole street layer is a handful of DOM nodes regardless of city size.
 */
import { cellTop, TILE_H, TILE_W } from "@/lib/iso";

const PLAZA: [number, number][] = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];
const N4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
const k = (x: number, y: number) => `${x},${y}`;

export type CityLayout = {
  land: { x0: number; y0: number; x1: number; y1: number }; // inclusive cell range of streets/blocks
  water: { x0: number; y0: number; x1: number; y1: number };
  rooms: Set<string>;
  lots: [number, number][];
  parks: [number, number][];
  /** world-space bounding box of everything drawn (for the SVG viewport) */
  box: { left: number; top: number; width: number; height: number };
  paths: {
    sidewalks: string;
    curbs: string;
    lanes: string;
    crossings: string;
    lots: string;
    parks: string;
    plaza: string;
    treesDark: string;
    treesLight: string;
    trunks: string;
    landTop: string;
    landSideL: string;
    landSideR: string;
    quay: string;
    waterTop: string;
    baseSideL: string;
    baseSideR: string;
    waves: string;
  };
  roads: { a: [number, number]; b: [number, number] }[]; // world-space road centre lines (for traffic)
  channels: { a: [number, number]; b: [number, number] }[]; // water lanes (for boats)
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const P = (gx: number, gy: number) => cellTop(gx, gy); // grid point (x, y) = top vertex of cell (x, y)
const pt = (gx: number, gy: number) => {
  const p = P(gx, gy);
  return `${r1(p.x)},${r1(p.y)}`;
};
/** Diamond of the rectangle of cells [x0..x1] x [y0..y1], optionally inset by `ins` cells. */
function rectDiamond(x0: number, y0: number, x1: number, y1: number, ins = 0): string {
  return `M${pt(x0 + ins, y0 + ins)}L${pt(x1 + 1 - ins, y0 + ins)}L${pt(x1 + 1 - ins, y1 + 1 - ins)}L${pt(x0 + ins, y1 + 1 - ins)}Z`;
}

export function layoutCity(roomCells: { x: number; y: number }[]): CityLayout {
  const rooms = new Set(roomCells.map((c) => k(c.x, c.y)));
  const occupied = new Set([...rooms, ...PLAZA.map(([x, y]) => k(x, y))]);
  const anchors: [number, number][] = [...PLAZA, ...roomCells.map((c) => [c.x, c.y] as [number, number])];
  const lotMap = new Map<string, [number, number]>();
  for (const [ax, ay] of anchors)
    for (const [dx, dy] of N4) {
      const c: [number, number] = [ax + dx, ay + dy];
      if (!occupied.has(k(...c))) lotMap.set(k(...c), c);
    }
  const lots = [...lotMap.values()];
  const all = [...anchors, ...lots];
  const xs = all.map((c) => c[0]);
  const ys = all.map((c) => c[1]);
  const land = { x0: Math.min(...xs) - 1, y0: Math.min(...ys) - 1, x1: Math.max(...xs) + 1, y1: Math.max(...ys) + 1 };
  const water = { x0: land.x0 - 3, y0: land.y0 - 3, x1: land.x1 + 3, y1: land.y1 + 3 };
  const lotSet = new Set(lots.map(([x, y]) => k(x, y)));
  const plazaSet = new Set(PLAZA.map(([x, y]) => k(x, y)));

  // blocks
  let sidewalks = "";
  let lotsP = "";
  let parksP = "";
  const parks: [number, number][] = [];
  const trees: [number, number, number][] = [];
  const SW = 0.1; // street half-width in cells (sidewalk inset)
  for (let x = land.x0; x <= land.x1; x++)
    for (let y = land.y0; y <= land.y1; y++) {
      const key = k(x, y);
      if (plazaSet.has(key)) continue;
      sidewalks += rectDiamond(x, y, x, y, SW);
      if (lotSet.has(key)) lotsP += rectDiamond(x, y, x, y, SW + 0.08);
      else if (!rooms.has(key)) {
        parks.push([x, y]);
        parksP += rectDiamond(x, y, x, y, SW + 0.05);
        // a little grove, deterministic per cell
        const seed = Math.abs((x * 73856093) ^ (y * 19349663));
        for (let i = 0; i < 5; i++) {
          const fx = 0.3 + (((seed >> (i * 3)) & 7) / 7) * 0.4;
          const fy = 0.3 + (((seed >> (i * 3 + 9)) & 7) / 7) * 0.4;
          trees.push([x + fx, y + fy, 12 + ((seed >> i) & 3) * 2]);
        }
      }
      if (rooms.has(key) || lotSet.has(key)) {
        // street trees at the block's outer corners
        for (const [fx, fy] of [
          [SW + 0.06, 1 - SW - 0.06],
          [1 - SW - 0.06, SW + 0.06],
        ])
          trees.push([x + fx, y + fy, 8]);
      }
    }
  // plaza park as one block
  const plaza = rectDiamond(0, 0, 1, 1, SW);

  // lane markings: every interior grid line, skipping the plaza's middle lines
  let lanes = "";
  let crossings = "";
  for (let gx = land.x0 + 1; gx <= land.x1; gx++) {
    let start: number | null = null;
    for (let gy = land.y0; gy <= land.y1 + 1; gy++) {
      const inPlaza = gx === 1 && gy >= 0 && gy < 2;
      const open = gy <= land.y1 && !inPlaza;
      if (open && start === null) start = gy;
      if ((!open || gy === land.y1 + 1) && start !== null) {
        const end = open ? gy + 1 : gy;
        lanes += `M${pt(gx, start + SW)}L${pt(gx, end - SW)}`;
        start = null;
      }
    }
  }
  for (let gy = land.y0 + 1; gy <= land.y1; gy++) {
    let start: number | null = null;
    for (let gx = land.x0; gx <= land.x1 + 1; gx++) {
      const inPlaza = gy === 1 && gx >= 0 && gx < 2;
      const open = gx <= land.x1 && !inPlaza;
      if (open && start === null) start = gx;
      if ((!open || gx === land.x1 + 1) && start !== null) {
        const end = open ? gx + 1 : gx;
        lanes += `M${pt(start + SW, gy)}L${pt(end - SW, gy)}`;
        start = null;
      }
    }
  }
  // zebra crossings around every interior intersection
  for (let gx = land.x0 + 1; gx <= land.x1; gx++)
    for (let gy = land.y0 + 1; gy <= land.y1; gy++) {
      if ((gx === 1 && gy === 1) || ((gx === 1 || gy === 1) && gx >= 0 && gx <= 2 && gy >= 0 && gy <= 2 && (gx === 1 ? gy : gx) === 1)) continue;
      for (let s = -2; s <= 2; s++) {
        const o = s * 0.03;
        crossings += `M${pt(gx - SW - 0.02, gy + o)}L${pt(gx - SW - 0.09, gy + o)}`;
        crossings += `M${pt(gx + o, gy - SW - 0.02)}L${pt(gx + o, gy - SW - 0.09)}`;
      }
    }

  let treesDark = "";
  let treesLight = "";
  let trunks = "";
  for (const [fx, fy, r] of trees) {
    const p = P(fx, fy);
    const cx = r1(p.x);
    const cy = r1(p.y);
    trunks += `M${cx} ${cy}v-${r1(r * 0.7)}`;
    treesDark += `M${r1(cx - r)} ${r1(cy - r)}a${r} ${r * 0.85} 0 1 0 ${2 * r} 0a${r} ${r * 0.85} 0 1 0 ${-2 * r} 0`;
    treesLight += `M${r1(cx - r * 0.75)} ${r1(cy - r * 1.25)}a${r1(r * 0.55)} ${r1(r * 0.45)} 0 1 0 ${r1(r * 1.1)} 0a${r1(r * 0.55)} ${r1(r * 0.45)} 0 1 0 ${r1(-r * 1.1)} 0`;
  }

  // land slab (raised quay) and the island base below the water
  const LAND_H = 14;
  const BASE_H = 70;
  const corner = (gx: number, gy: number, dz = 0) => {
    const p = P(gx, gy);
    return `${r1(p.x)},${r1(p.y + dz)}`;
  };
  const landTop = rectDiamond(land.x0, land.y0, land.x1, land.y1);
  const landSideL = `M${corner(land.x0, land.y1 + 1)}L${corner(land.x1 + 1, land.y1 + 1)}L${corner(land.x1 + 1, land.y1 + 1, LAND_H)}L${corner(land.x0, land.y1 + 1, LAND_H)}Z`;
  const landSideR = `M${corner(land.x1 + 1, land.y1 + 1)}L${corner(land.x1 + 1, land.y0)}L${corner(land.x1 + 1, land.y0, LAND_H)}L${corner(land.x1 + 1, land.y1 + 1, LAND_H)}Z`;
  const quay = landTop;
  const waterTop = rectDiamond(water.x0, water.y0, water.x1, water.y1);
  const baseSideL = `M${corner(water.x0, water.y1 + 1)}L${corner(water.x1 + 1, water.y1 + 1)}L${corner(water.x1 + 1, water.y1 + 1, BASE_H)}L${corner(water.x0, water.y1 + 1, BASE_H)}Z`;
  const baseSideR = `M${corner(water.x1 + 1, water.y1 + 1)}L${corner(water.x1 + 1, water.y0)}L${corner(water.x1 + 1, water.y0, BASE_H)}L${corner(water.x1 + 1, water.y1 + 1, BASE_H)}Z`;
  let waves = "";
  for (let i = 0; i < 40; i++) {
    const s = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    const t = Math.abs(Math.sin(i * 78.233) * 12345.678) % 1;
    const gx = water.x0 + s * (water.x1 - water.x0 + 1);
    const gy = water.y0 + t * (water.y1 - water.y0 + 1);
    if (gx > land.x0 - 0.3 && gx < land.x1 + 1.3 && gy > land.y0 - 0.3 && gy < land.y1 + 1.3) continue;
    const p = P(gx, gy);
    waves += `M${r1(p.x)} ${r1(p.y)}q6 -3 12 0t12 0`;
  }

  // traffic lanes (centre lines of the streets) and boat channels
  const roads: CityLayout["roads"] = [];
  const toW = (gx: number, gy: number): [number, number] => {
    const p = P(gx, gy);
    return [p.x, p.y];
  };
  for (let gx = land.x0 + 1; gx <= land.x1; gx++) if (gx !== 1) roads.push({ a: toW(gx, land.y0 + 0.2), b: toW(gx, land.y1 + 0.8) });
  for (let gy = land.y0 + 1; gy <= land.y1; gy++) if (gy !== 1) roads.push({ a: toW(land.x0 + 0.2, gy), b: toW(land.x1 + 0.8, gy) });
  const channels: CityLayout["channels"] = [
    { a: toW(water.x0 + 0.3, land.y1 + 2.2), b: toW(water.x1 + 0.7, land.y1 + 2.2) },
    { a: toW(land.x1 + 2.3, water.y1 + 0.7), b: toW(land.x1 + 2.3, water.y0 + 0.3) },
    { a: toW(water.x1 + 0.6, land.y0 - 1.6), b: toW(water.x0 + 0.4, land.y0 - 1.6) },
  ];

  const tl = P(water.x0, water.y1 + 1);
  const tr = P(water.x1 + 1, water.y0);
  const tt = P(water.x0, water.y0);
  const tb = P(water.x1 + 1, water.y1 + 1);
  const box = { left: tl.x - 20, top: tt.y - 20, width: tr.x - tl.x + 40, height: tb.y - tt.y + BASE_H + 40 };

  return {
    land,
    water,
    rooms,
    lots,
    parks,
    box,
    roads,
    channels,
    paths: {
      sidewalks,
      curbs: sidewalks,
      lanes,
      crossings,
      lots: lotsP,
      parks: parksP,
      plaza,
      treesDark,
      treesLight,
      trunks,
      landTop,
      landSideL,
      landSideR,
      quay,
      waterTop,
      baseSideL,
      baseSideR,
      waves,
    },
  };
}

export { TILE_W, TILE_H };
