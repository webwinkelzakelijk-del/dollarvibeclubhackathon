import * as THREE from "three";
import { emitOf, KIND, Parts, type PBR } from "@/features/city3d/parts";

/**
 * T-2 — small interior props in the city's material (merged into the storefront's single
 * structure mesh). (x, z) = foot position in the unit's local frame, `rot` = 0 faces +Z.
 */
const MATTE: PBR = [0.75, 0.05];
const SATIN: PBR = [0.45, 0.2];
const METAL: PBR = [0.3, 0.85];
const DARK = "#1d232c";
const WHITE = "#eef0f2";
const WOOD = "#9b7550";
const SCREEN = "#72C6BD";

type B = (p: Parts, at: (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: string, pbr: PBR, e?: ReturnType<typeof emitOf>) => void, brand: string, accent: string) => void;

const PROPS: Record<string, B> = {
  clothesRack: (_p, at, brand, accent) => {
    at(-0.11, 0, -0.004, -0.104, 0.15, 0.004, "#8a98a8", METAL);
    at(0.104, 0, -0.004, 0.11, 0.15, 0.004, "#8a98a8", METAL);
    at(-0.11, 0.145, -0.004, 0.11, 0.152, 0.004, "#8a98a8", METAL);
    const cols = [brand, accent, WHITE, DARK, brand];
    for (let i = 0; i < 5; i++) at(-0.09 + i * 0.04, 0.055, -0.022, -0.065 + i * 0.04, 0.145, 0.022, cols[i], MATTE);
  },
  displayTable: (_p, at, brand, accent) => {
    at(-0.09, 0, -0.05, 0.09, 0.07, 0.05, WOOD, MATTE);
    at(-0.07, 0.07, -0.03, -0.03, 0.095, 0.0, brand, SATIN);
    at(-0.01, 0.07, -0.02, 0.03, 0.09, 0.02, accent, SATIN);
    at(0.045, 0.07, -0.03, 0.075, 0.1, 0.0, WHITE, SATIN);
  },
  meetingTable: (_p, at, brand) => {
    at(-0.11, 0.06, -0.05, 0.11, 0.067, 0.05, WHITE, MATTE);
    at(-0.01, 0, -0.01, 0.01, 0.06, 0.01, DARK, METAL);
    for (const [x, z] of [[-0.08, -0.08], [0, -0.08], [0.08, -0.08], [-0.08, 0.08], [0, 0.08], [0.08, 0.08]]) at(x - 0.02, 0, z - 0.02, x + 0.02, 0.04, z + 0.02, brand, MATTE);
  },
  wallShelf: (_p, at, brand, accent) => {
    at(-0.12, 0, -0.02, 0.12, 0.2, 0.02, WHITE, MATTE);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) at(-0.1 + i * 0.055, 0.02 + r * 0.06, 0.02, -0.065 + i * 0.055, 0.06 + r * 0.06, 0.03, (r + i) % 2 ? brand : accent, SATIN);
  },
  counter: (_p, at, brand) => {
    at(-0.1, 0, -0.03, 0.1, 0.07, 0.03, brand, SATIN);
    at(-0.105, 0.07, -0.035, 0.105, 0.078, 0.035, WHITE, MATTE);
  },
  display: (_p, at, brand, accent) => {
    at(-0.07, 0, -0.04, 0.07, 0.05, 0.04, WHITE, MATTE);
    at(-0.04, 0.05, -0.015, -0.01, 0.09, 0.015, brand, SATIN);
    at(0.01, 0.05, -0.015, 0.045, 0.08, 0.015, accent, SATIN);
  },
  plant: (_p, at) => {
    at(-0.025, 0, -0.025, 0.025, 0.04, 0.025, WHITE, MATTE);
    at(-0.035, 0.04, -0.035, 0.035, 0.11, 0.035, "#3f9a5a", MATTE);
  },
  deskScreens: (_p, at, brand) => {
    at(-0.09, 0.055, -0.04, 0.09, 0.062, 0.04, WHITE, MATTE);
    at(-0.085, 0, -0.035, -0.078, 0.055, 0.035, DARK, METAL);
    at(0.078, 0, -0.035, 0.085, 0.055, 0.035, DARK, METAL);
    at(-0.06, 0.062, -0.03, -0.005, 0.1, -0.024, DARK, METAL, emitOf(SCREEN, KIND.led, 0.9));
    at(0.005, 0.062, -0.03, 0.06, 0.1, -0.024, DARK, METAL, emitOf(brand, KIND.led, 0.9));
  },
  reception: (_p, at, brand) => {
    at(-0.12, 0, -0.035, 0.12, 0.075, 0.035, brand, SATIN);
    at(-0.125, 0.075, -0.04, 0.125, 0.083, 0.04, WHITE, MATTE, emitOf("#fff3d2", KIND.window, 0.5));
  },
  camera: (_p, at, brand) => {
    at(-0.004, 0, -0.004, 0.004, 0.09, 0.004, DARK, METAL);
    at(-0.022, 0.09, -0.016, 0.022, 0.115, 0.016, DARK, METAL);
    at(-0.008, 0.095, 0.016, 0.008, 0.11, 0.03, brand, SATIN, emitOf(brand, KIND.led, 0.8));
  },
  softbox: (_p, at) => {
    at(-0.004, 0, -0.004, 0.004, 0.11, 0.004, DARK, METAL);
    at(-0.035, 0.1, -0.012, 0.035, 0.15, 0.012, WHITE, MATTE, emitOf("#fff6e0", KIND.led, 1.2));
  },
  onair: (_p, at) => {
    at(-0.004, 0, -0.004, 0.004, 0.12, 0.004, DARK, METAL);
    at(-0.05, 0.12, -0.008, 0.05, 0.155, 0.008, "#E5322D", SATIN, emitOf("#E5322D", KIND.led, 1.6));
  },
  rack: (_p, at, brand) => {
    at(-0.04, 0, -0.035, 0.04, 0.17, 0.035, DARK, METAL);
    for (let i = 0; i < 5; i++) at(-0.032, 0.02 + i * 0.03, 0.035, 0.032, 0.026 + i * 0.03, 0.037, i % 2 ? SCREEN : brand, SATIN, emitOf(i % 2 ? SCREEN : brand, KIND.led, 1.1));
  },
  treadmill: (_p, at, brand) => {
    at(-0.035, 0, -0.08, 0.035, 0.02, 0.08, DARK, METAL);
    at(-0.035, 0.02, -0.08, 0.035, 0.085, -0.07, "#8a98a8", METAL);
    at(-0.025, 0.085, -0.08, 0.025, 0.1, -0.065, brand, SATIN, emitOf(brand, KIND.led, 0.9));
  },
  weights: (_p, at, brand) => {
    at(-0.08, 0, -0.02, 0.08, 0.045, 0.02, "#8a98a8", METAL);
    for (let i = 0; i < 4; i++) at(-0.07 + i * 0.038, 0.045, -0.015, -0.045 + i * 0.038, 0.07, 0.015, i % 2 ? brand : DARK, SATIN);
  },
  cafeTable: (_p, at, brand) => {
    for (const x of [-0.06, 0.06]) {
      at(x - 0.004, 0, -0.004, x + 0.004, 0.05, 0.004, DARK, METAL);
      at(x - 0.03, 0.05, -0.03, x + 0.03, 0.055, 0.03, WHITE, MATTE);
      at(x - 0.015, 0, 0.035, x + 0.015, 0.03, 0.06, brand, SATIN);
    }
  },
  shelf: (_p, at, brand, accent) => {
    at(-0.08, 0, -0.025, 0.08, 0.18, 0.025, WOOD, MATTE);
    for (let i = 0; i < 4; i++) at(-0.07, 0.015 + i * 0.042, 0.025, 0.07, 0.045 + i * 0.042, 0.03, i % 2 ? brand : accent, MATTE);
  },
  globe: (_p, at) => {
    at(-0.012, 0, -0.012, 0.012, 0.05, 0.012, WOOD, MATTE);
    at(-0.03, 0.05, -0.03, 0.03, 0.11, 0.03, "#4f928d", SATIN);
  },
  sofa: (_p, at, brand) => {
    at(-0.1, 0, -0.035, 0.1, 0.035, 0.035, brand, MATTE);
    at(-0.1, 0.035, -0.035, 0.1, 0.08, -0.02, brand, MATTE);
  },
  dj: (_p, at, brand) => {
    at(-0.06, 0, -0.03, 0.06, 0.07, 0.03, DARK, METAL);
    at(-0.05, 0.07, -0.02, -0.01, 0.074, 0.02, brand, SATIN, emitOf(brand, KIND.led, 1.3));
    at(0.01, 0.07, -0.02, 0.05, 0.074, 0.02, SCREEN, SATIN, emitOf(SCREEN, KIND.led, 1.3));
  },
  canvas: (_p, at, brand) => {
    at(-0.004, 0, -0.004, 0.004, 0.12, 0.004, WOOD, MATTE);
    at(-0.05, 0.06, 0.004, 0.05, 0.13, 0.01, brand, MATTE);
  },
  easel: (_p, at, brand) => {
    at(-0.025, 0, -0.004, -0.018, 0.13, 0.004, WOOD, MATTE);
    at(0.018, 0, -0.004, 0.025, 0.13, 0.004, WOOD, MATTE);
    at(-0.045, 0.06, 0.004, 0.045, 0.12, 0.01, WHITE, MATTE);
    at(-0.02, 0.075, 0.01, 0.02, 0.1, 0.012, brand, MATTE);
  },
};

/** Add a prop to `p` at local (x, z) on floor height y, rotated by `rot` (radians, about Y). */
export function addProp(p: Parts, id: string, x: number, y: number, z: number, rot: number, brand: string, accent: string) {
  const fn = PROPS[id];
  if (!fn) return;
  const m = new THREE.Matrix4().makeRotationY(rot).premultiply(new THREE.Matrix4().makeTranslation(x, y, z));
  const at = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: string, pbr: PBR, e?: ReturnType<typeof emitOf>) => {
    const g = new THREE.BoxGeometry(Math.max(1e-3, x1 - x0), Math.max(1e-3, y1 - y0), Math.max(1e-3, z1 - z0));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    p.geo(g, m, c, pbr, e);
  };
  fn(p, at, brand, accent);
}
