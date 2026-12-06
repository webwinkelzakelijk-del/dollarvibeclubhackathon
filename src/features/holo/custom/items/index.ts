/**
 * R-2 — procedural ITEM BUILDERS: one small function per catalog kind (./../catalog.ts), each returning primitive
 * parts in item-local space (see ./parts.ts). No models, no downloads; a few variants each; the item's tint drives
 * the "tint" / "glowTint" roles. Wall items hug the back edge (z = -fd/2).
 */
import type { ItemKind } from "../catalog";
import { B, C, chairAt, E, K, legs, S, type Builder, type ItemDef, type Part } from "./parts";

const PI = Math.PI;
const def = (parts: Part[], slot?: ItemDef["slot"]): ItemDef => ({ parts, slot });

const plantTop = (x: number, y: number, z: number, s: number, v: number): Part[] =>
  v === 2
    ? [C(x, y, z, 0.06 * s, 1.1 * s, "wood", { e: false }), ...[0, 1, 2, 3, 4].map((i) => E(x + Math.cos(i * 1.26) * 0.28 * s, y + 1.12 * s, z + Math.sin(i * 1.26) * 0.28 * s, 0.62 * s, 0.1 * s, 0.22 * s, i % 2 ? "leaf" : "leaf2", { ry: -i * 1.26, e: false }))]
    : v === 3
      ? [C(x, y, z, 0.22 * s, 0.6 * s, "leaf", { e: false }), C(x + 0.14 * s, y + 0.25 * s, z, 0.1 * s, 0.25 * s, "leaf2", { e: false })]
      : [S(x, y + 0.25 * s, z, 0.5 * s, "leaf", { e: false }), S(x + 0.12 * s, y + 0.45 * s, z - 0.05 * s, 0.34 * s, "leaf2", { e: false }), S(x - 0.12 * s, y + 0.4 * s, z + 0.08 * s, 0.3 * s, "leaf2", { e: false })];

export const BUILDERS: Record<ItemKind, Builder> = {
  /* ------------------------------------------------ seating ------------------------------------------------ */
  chair: (v) =>
    v === 0
      ? def([C(0, 0, 0, 0.5, 0.04, "dark"), C(0, 0.04, 0, 0.05, 0.38, "metal", { e: false }), B(0, 0.42, 0, 0.48, 0.08, 0.46, "tint"), B(0, 0.5, -0.21, 0.46, 0.5, 0.07, "tint"), B(-0.25, 0.5, 0, 0.04, 0.16, 0.34, "dark"), B(0.25, 0.5, 0, 0.04, 0.16, 0.34, "dark")])
      : v === 1
        ? def(chairAt(0, 0, 0, "wood", "wood"))
        : def([...chairAt(0, 0, 0, "tint", "metal")]),
  stool: (v) => def([v === 0 ? C(0, 0.72, 0, 0.36, 0.06, "tint") : B(0, 0.72, 0, 0.34, 0.06, 0.34, "tint"), C(0, 0, 0, 0.05, 0.72, "metal", { e: false }), C(0, 0, 0, 0.34, 0.03, "dark"), C(0, 0.28, 0, 0.3, 0.025, "metal", { e: false })]),
  armchair: (v) =>
    def([
      B(0, 0.08, 0.04, 0.82, 0.32, 0.72, "tint"),
      B(0, 0.4, 0.06, 0.6, 0.1, 0.6, "fabric"),
      B(0, 0.08, -0.32, 0.82, v === 1 ? 0.95 : 0.72, 0.16, "tint"),
      B(-0.37, 0.4, 0.04, 0.12, v === 1 ? 0.32 : 0.22, 0.72, "tint"),
      B(0.37, 0.4, 0.04, 0.12, v === 1 ? 0.32 : 0.22, 0.72, "tint"),
      ...legs(0.78, 0.7, 0.08, "dark", 0.05, 0.02),
    ]),
  sofa: (v, fw) => {
    const w = v === 1 ? 2 : fw - 0.15;
    const parts: Part[] = [B(0, 0.08, 0.04, w, 0.3, 0.84, "tint"), B(0, 0.08, -0.34, w, 0.78, 0.18, "tint"), B(-w / 2 + 0.08, 0.38, 0.04, 0.16, 0.22, 0.84, "tint"), B(w / 2 - 0.08, 0.38, 0.04, 0.16, 0.22, 0.84, "tint"), ...legs(w - 0.1, 0.8, 0.08, "dark", 0.05, 0.02)];
    const n = v === 1 ? 2 : 3;
    for (let i = 0; i < n; i++) parts.push(B(-w / 2 + 0.16 + ((w - 0.32) / n) * (i + 0.5), 0.38, 0.08, (w - 0.32) / n - 0.04, 0.1, 0.66, "fabric", { e: false }));
    if (v === 2) parts.push(B(w / 2 - 0.5, 0.08, 0.7, 0.84, 0.3, 0.6, "tint"), B(w / 2 - 0.5, 0.38, 0.7, 0.76, 0.1, 0.56, "fabric", { e: false }));
    return def(parts);
  },
  bench: (v, fw) =>
    v === 0
      ? def([...[-0.15, 0, 0.15].map((z) => B(0, 0.42, z, fw - 0.2, 0.05, 0.12, "wood")), B(-fw / 2 + 0.25, 0, 0, 0.08, 0.42, 0.42, "dark"), B(fw / 2 - 0.25, 0, 0, 0.08, 0.42, 0.42, "dark")])
      : def([B(0, 0.08, 0, fw - 0.2, 0.36, 0.46, "tint"), B(0, 0, 0, fw - 0.3, 0.08, 0.4, "dark")]),
  beanbag: (v) => def(v === 0 ? [E(0, 0.24, 0, 0.82, 0.5, 0.82, "tint"), E(0, 0.42, -0.18, 0.6, 0.4, 0.3, "tint")] : [E(0, 0.18, 0.05, 0.7, 0.36, 0.9, "tint"), E(0, 0.4, -0.3, 0.66, 0.5, 0.3, "tint")]),
  pouf: (v) => def(v === 0 ? [C(0, 0, 0, 0.56, 0.42, "tint"), C(0, 0.42, 0, 0.5, 0.02, "fabric", { e: false })] : [B(0, 0, 0, 0.5, 0.42, 0.5, "tint")]),
  /* ------------------------------------------------ tables ------------------------------------------------- */
  desk: (v, fw) => {
    const h = v === 1 ? 1.05 : 0.74;
    const w = fw - 0.2;
    const parts: Part[] = [B(0, h, 0, w, 0.05, 0.78, "wood"), B(-w / 2 + 0.05, 0, 0, 0.06, h, 0.7, "dark"), B(w / 2 - 0.05, 0, 0, 0.06, h, 0.7, "dark"), B(0, h * 0.35, -0.3, w - 0.1, 0.04, 0.04, "dark", { e: false })];
    const mon = (x: number) => [B(x, h + 0.05, -0.2, 0.04, 0.22, 0.04, "dark", { e: false }), B(x, h + 0.22, -0.22, 0.56, 0.34, 0.04, "dark"), B(x, h + 0.245, -0.195, 0.5, 0.29, 0.01, "screen", { e: false })];
    if (v === 2) parts.push(...mon(-0.5), ...mon(0.5), B(0, h + 0.05, 0, 0.04, 0.3, 0.7, "glass", { e: false }));
    else parts.push(...mon(0), B(0.1, h + 0.05, 0.12, 0.4, 0.02, 0.14, "light", { e: false }));
    if (v === 0) parts.push(B(w / 2 - 0.3, 0, 0.0, 0.4, 0.55, 0.6, "body"));
    return def(parts);
  },
  table: (v, fw, fd) =>
    v === 1
      ? def([C(0, 0.72, 0, 1.3, 0.05, "wood"), C(0, 0.04, 0, 0.09, 0.68, "dark", { e: false }), C(0, 0, 0, 0.6, 0.04, "dark"), ...[0, 1, 2, 3].flatMap((i) => chairAt(Math.cos(i * PI * 0.5 + PI / 4) * 0.78, Math.sin(i * PI * 0.5 + PI / 4) * 0.78, -i * PI * 0.5 - PI / 4 - PI / 2))])
      : v === 2
        ? def([B(0, 0.72, 0, fw - 0.1, 0.06, 0.9, "wood"), ...legs(fw - 0.2, 0.8, 0.72, "dark"), ...[-0.5, 0.5].flatMap((x) => [...chairAt(x, -0.7, 0), ...chairAt(x, 0.7, PI)])])
        : def([B(0, 0.72, 0, 1.1, 0.06, 1.1, "wood"), ...legs(1.05, 1.05, 0.72, "dark"), ...chairAt(0, -0.78, 0), ...chairAt(0, 0.78, PI), ...chairAt(-0.78, 0, PI / 2 + PI), ...chairAt(0.78, 0, PI / 2)].filter(() => fd > 0)),
  "coffee-table": (v, fw) => def(v === 1 ? [C(0, 0.36, 0, 0.9, 0.05, "wood"), C(0, 0, 0, 0.12, 0.36, "dark", { e: false })] : [B(0, 0.34, 0, fw - 0.5, 0.06, 0.6, "wood"), B(0, 0, 0, fw - 0.6, 0.06, 0.5, "dark"), ...legs(fw - 0.55, 0.56, 0.34, "dark", 0.05, 0)]),
  "meeting-table": (v, fw, fd) => {
    const w = fw - 0.9;
    const parts: Part[] = [v === 1 ? E(0, 0.75, 0, w, 0.06, fd - 0.9, "wood") : B(0, 0.72, 0, w, 0.06, fd - 0.9, "wood"), B(-w / 4, 0, 0, 0.1, 0.72, 0.3, "dark"), B(w / 4, 0, 0, 0.1, 0.72, 0.3, "dark"), B(0, 0.78, 0, 0.4, 0.04, 0.24, "glowTint", { e: false })];
    for (const x of [-w / 3, 0, w / 3]) parts.push(...chairAt(x, -(fd / 2) + 0.22, 0), ...chairAt(x, fd / 2 - 0.22, PI));
    return def(parts);
  },
  reception: (v, fw) =>
    v === 1
      ? def([...[-1, 0, 1].map((i) => B(i * 0.9, 0, -0.05 + Math.abs(i) * 0.12, 0.92, 1.05, 0.5, "tint", { ry: -i * 0.25 })), ...[-1, 0, 1].map((i) => B(i * 0.9, 1.05, -0.05 + Math.abs(i) * 0.12, 0.96, 0.05, 0.58, "light", { ry: -i * 0.25 })), B(0, 0.4, 0.21, 1.4, 0.05, 0.02, "glow", { e: false })])
      : def([B(0, 0, 0, fw - 0.2, 1.05, 0.55, "tint"), B(0, 1.05, 0.03, fw - 0.1, 0.05, 0.64, "light"), B(0, 0.12, 0.28, fw - 0.4, 0.04, 0.02, "glow", { e: false }), B(0, 0, -0.45, fw - 0.4, 0.74, 0.3, "body"), B(0.5, 0.74, -0.42, 0.5, 0.3, 0.03, "dark")]),
  "side-table": (v) => def(v === 0 ? [C(0, 0.5, 0, 0.46, 0.04, "wood"), C(0, 0, 0, 0.05, 0.5, "metal", { e: false }), C(0, 0, 0, 0.3, 0.03, "metal")] : [B(0, 0, 0, 0.44, 0.52, 0.44, "tint"), C(0.05, 0.52, 0.04, 0.12, 0.18, "pot"), ...plantTop(0.05, 0.6, 0.04, 0.4, 0)]),
  /* ------------------------------------------------ storage ------------------------------------------------ */
  shelf: (v, fw, fd) => {
    const z0 = -fd / 2 + 0.2;
    const w = fw - 0.15;
    const parts: Part[] = [];
    if (v === 2) {
      parts.push(B(-w / 2, 0, z0, 0.06, 2.2, 0.06, "wood", { rx: -0.12 }), B(w / 2, 0, z0, 0.06, 2.2, 0.06, "wood", { rx: -0.12 }));
      for (let i = 0; i < 4; i++) parts.push(B(0, 0.3 + i * 0.5, z0 + 0.12 - i * 0.05, w, 0.04, 0.38 - i * 0.05, "wood"));
    } else {
      parts.push(B(0, 0, z0, w, 2.1, 0.04, "body"), B(-w / 2 + 0.02, 0, z0 + 0.18, 0.04, 2.1, 0.36, "dark"), B(w / 2 - 0.02, 0, z0 + 0.18, 0.04, 2.1, 0.36, "dark"));
      for (let i = 0; i < 5; i++) parts.push(B(0, i * 0.5, z0 + 0.18, w, 0.04, 0.36, "dark", { e: i === 0 || i === 4 }));
      if (v === 1) parts.push(B(0, 0, z0 + 0.18, 0.04, 2.1, 0.36, "dark"));
      // books / boxes
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++) {
          if ((i * 7 + j * 3) % 5 === 0) continue;
          const x = -w / 2 + 0.2 + j * (w - 0.3) / 4;
          parts.push(B(x, 0.04 + i * 0.5, z0 + 0.18, 0.1 + ((i + j) % 3) * 0.05, 0.3 + ((i * j) % 3) * 0.04, 0.26, (i + j) % 3 === 0 ? "tint" : (i + j) % 3 === 1 ? "paper" : "light", { e: false }));
        }
    }
    return def(parts);
  },
  cabinet: (v, fw, fd) => {
    const h = v === 1 ? 1.9 : 0.9;
    const z0 = -fd / 2 + 0.3;
    return def([B(0, 0.05, z0, fw - 0.15, h, 0.55, "tint"), B(0, 0, z0, fw - 0.25, 0.05, 0.5, "dark"), B(0, 0.05 + h / 2, z0 + 0.28, 0.02, h - 0.1, 0.01, "dark", { e: false }), B(-0.12, 0.05 + h * 0.55, z0 + 0.285, 0.03, 0.18, 0.02, "metal", { e: false }), B(0.12, 0.05 + h * 0.55, z0 + 0.285, 0.03, 0.18, 0.02, "metal", { e: false }), ...(v === 0 ? [C(-0.5, 0.95, z0, 0.2, 0.3, "pot"), ...plantTop(-0.5, 1.2, z0, 0.5, 0)] : [])]);
  },
  "trophy-case": (v, fw, fd) => {
    const z0 = -fd / 2 + 0.25;
    const w = fw - 0.2;
    const parts: Part[] = [B(0, 0, z0, w, 0.5, 0.45, "dark"), B(0, 2.1, z0, w, 0.08, 0.45, "dark"), B(-w / 2, 0.5, z0, 0.05, 1.6, 0.45, "dark"), B(w / 2, 0.5, z0, 0.05, 1.6, 0.45, "dark"), B(0, 0.5, z0 - 0.2, w, 1.6, 0.03, "body")];
    if (v === 0) parts.push(B(0, 0.5, z0 + 0.2, w - 0.06, 1.6, 0.01, "glass", { e: false }));
    for (const y of [0.5, 1.05, 1.6]) parts.push(B(0, y, z0, w - 0.1, 0.03, 0.4, "light", { e: false }));
    const cup = (x: number, y: number, s: number): Part[] => [C(x, y, z0, 0.1 * s, 0.05, "gold", { e: false }), C(x, y + 0.05, z0, 0.04 * s, 0.12 * s, "gold", { e: false }), K(x, y + 0.05 + 0.12 * s, z0, 0.22 * s, 0.18 * s, "gold", { rx: PI, e: false })];
    parts.push(...cup(-0.5, 0.53, 1.2), ...cup(0.1, 0.53, 1), ...cup(0.55, 0.53, 0.9), ...cup(-0.3, 1.08, 1), ...cup(0.4, 1.08, 1.3), ...cup(0, 1.63, 1.4));
    parts.push(B(0, 2.0, z0 + 0.23, w - 0.2, 0.04, 0.01, "glowGold", { e: false }));
    return def(parts);
  },
  "display-case": (v) =>
    v === 0
      ? def([B(0, 0, 0, 0.7, 0.9, 0.7, "tint"), B(0, 0.9, 0, 0.66, 0.5, 0.66, "glass", { e: true }), B(0, 1.4, 0, 0.7, 0.04, 0.7, "dark"), B(0, 1.38, 0, 0.5, 0.02, 0.5, "glowCream", { e: false })], { p: [0, 1.12, 0], w: 0.42, h: 0.42 })
      : def([B(0, 0, 0, 0.9, 1.0, 0.6, "tint"), B(0, 1.0, 0, 0.86, 0.25, 0.56, "glass"), B(0, 0.5, 0.31, 0.7, 0.03, 0.01, "glow", { e: false })], { p: [0, 0.55, 0.305], w: 0.6, h: 0.32 }),
  rack: (v, fw) => {
    const w = fw - 0.3;
    const parts: Part[] = [B(-w / 2, 0, 0, 0.05, 1.7, 0.05, "metal"), B(w / 2, 0, 0, 0.05, 1.7, 0.05, "metal"), C(0, 1.65, 0, 0.04, w, "metal", { rz: PI / 2, e: false }), B(-w / 2, 0, 0, 0.05, 0.05, 0.6, "metal"), B(w / 2, 0, 0, 0.05, 0.05, 0.6, "metal")];
    const n = 7;
    for (let i = 0; i < n; i++) parts.push(B(-w / 2 + 0.2 + i * ((w - 0.4) / (n - 1)), v === 1 && i % 2 ? 0.85 : 0.75, 0, 0.08, 0.85, 0.5, i % 3 === 0 ? "tint" : i % 3 === 1 ? "fabric" : "light", { e: false }));
    if (v === 1) parts.push(B(0, 0.25, 0, w, 0.04, 0.5, "wood"));
    return def(parts);
  },
  locker: (v, fw, fd) => {
    const n = v === 1 ? 3 : 2;
    const w = fw - 0.15;
    const z0 = -fd / 2 + 0.28;
    const parts: Part[] = [B(0, 0, z0, w, 1.95, 0.5, "tint")];
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (w / n) * (i + 0.5);
      parts.push(B(x, 0.05, z0 + 0.25, w / n - 0.06, 1.85, 0.01, "body", { e: true }));
      for (let k = 0; k < 4; k++) parts.push(B(x, 1.55 + k * 0.06, z0 + 0.255, w / n - 0.3, 0.015, 0.01, "dark", { e: false }));
      parts.push(B(x + w / n / 2 - 0.12, 1.0, z0 + 0.26, 0.03, 0.14, 0.02, "metal", { e: false }));
    }
    return def(parts);
  },
  downloads: (v, fw, fd) => {
    const z0 = -fd / 2 + 0.22;
    const w = fw - 0.15;
    const parts: Part[] = [B(0, 0, z0, w, 0.08, 0.4, "dark"), B(-w / 2 + 0.03, 0, z0, 0.06, 2.0, 0.4, "tint"), B(w / 2 - 0.03, 0, z0, 0.06, 2.0, 0.4, "tint"), B(0, 2.0, z0, w, 0.06, 0.4, "tint"), B(0, 0, z0 - 0.18, w, 2.0, 0.03, "body")];
    // the media panel (file list) on the upper half, folders / boxes on the shelves below
    for (const y of [0.45, 0.9]) {
      parts.push(B(0, y, z0, w - 0.1, 0.04, 0.36, "light", { e: false }));
      for (let i = 0; i < 6; i++) parts.push(B(-w / 2 + 0.25 + i * ((w - 0.5) / 5), y + 0.04, z0 + 0.02, v === 1 ? 0.2 : 0.08, v === 1 ? 0.2 : 0.3, 0.26, i % 3 === 0 ? "tint" : i % 3 === 1 ? "paper" : "gold", { e: false, rz: v === 1 ? 0 : (i % 2 ? 0.08 : -0.05) }));
    }
    parts.push(B(0, 0.12, z0 + 0.205, w - 0.3, 0.03, 0.01, "glow", { e: false }));
    return def(parts, { p: [0, 1.58, z0 + 0.03], w: w - 0.3, h: 0.72 });
  },
  "link-portal": (v) =>
    v === 0
      ? def([B(-0.42, 0, 0, 0.12, 2.3, 0.16, "tint"), B(0.42, 0, 0, 0.12, 2.3, 0.16, "tint"), B(0, 2.3, 0, 0.96, 0.14, 0.16, "tint"), B(-0.36, 0.05, 0.085, 0.03, 2.2, 0.01, "glowTint", { e: false }), B(0.36, 0.05, 0.085, 0.03, 2.2, 0.01, "glowTint", { e: false }), B(0, 0, 0, 0.96, 0.04, 0.4, "dark")], { p: [0, 1.15, 0.01], w: 0.7, h: 1.6 })
      : def([B(0, 0, 0, 0.8, 0.06, 0.4, "dark"), B(0, 0.06, -0.05, 0.86, 1.9, 0.08, "tint"), B(0, 1.97, -0.05, 0.86, 0.04, 0.08, "glowTint", { e: false })], { p: [0, 1.1, 0.0], w: 0.72, h: 1.4 }),
  "brochure-stand": () =>
    def([B(0, 0, 0, 0.5, 0.04, 0.4, "dark"), B(0, 0.04, -0.05, 0.04, 1.2, 0.04, "metal", { e: false }), B(0, 0.9, -0.02, 0.5, 0.62, 0.05, "tint", { rx: -0.2 }), ...[0, 1, 2].map((i) => B(-0.15 + i * 0.15, 0.45, 0.06, 0.12, 0.2, 0.02, i === 1 ? "gold" : "paper", { rx: -0.2, e: false }))], { p: [0, 1.21, 0.04], w: 0.42, h: 0.52, rx: -0.2 }),
  /* ------------------------------------------------ decor -------------------------------------------------- */
  plant: (v) => (v === 1 ? def([C(0, 0, 0, 0.42, 0.5, "pot"), C(0, 0.5, 0, 0.05, 0.6, "wood", { e: false }), ...plantTop(0, 0.9, 0, 1.4, 0)]) : v === 2 ? def([C(0, 0, 0, 0.5, 0.42, "pot"), ...plantTop(0, 0.42, 0, 1.1, 2)]) : v === 3 ? def([C(0, 0, 0, 0.36, 0.3, "pot"), ...plantTop(0, 0.3, 0, 1, 3)]) : def([C(0, 0, 0, 0.44, 0.4, "pot"), ...plantTop(0, 0.38, 0, 1, 0)])),
  planter: (v, fw) => {
    const w = fw - 0.15;
    const parts: Part[] = [B(0, 0, 0, w, 0.5, 0.6, "tint")];
    if (v === 0) parts.push(B(0, 0.5, 0, w - 0.1, 0.45, 0.5, "leaf", { e: false }), ...[-0.6, 0, 0.6].map((x) => S(x, 0.92, 0, 0.5, "leaf2", { e: false })));
    else for (let i = 0; i < 8; i++) parts.push(S(-w / 2 + 0.18 + i * ((w - 0.36) / 7), 0.62 + (i % 2) * 0.08, (i % 3) * 0.1 - 0.1, 0.22, i % 2 ? "leaf" : "glowGold", { e: false }), C(-w / 2 + 0.18 + i * ((w - 0.36) / 7), 0.5, 0, 0.03, 0.12, "leaf2", { e: false }));
    return def(parts);
  },
  rug: (v, fw, fd) => def(v === 1 ? [C(0, 0, 0, Math.min(fw, fd) - 0.2, 0.02, "tint", { e: false }), C(0, 0.005, 0, Math.min(fw, fd) - 0.5, 0.02, "fabric", { e: false })] : v === 2 ? [B(0, 0, 0, fw - 0.2, 0.02, 1.0, "tint", { e: false }), B(0, 0.005, 0, fw - 0.4, 0.02, 0.7, "fabric", { e: false })] : [B(0, 0, 0, fw - 0.2, 0.02, fd - 0.2, "tint", { e: false }), B(0, 0.005, 0, fw - 0.5, 0.02, fd - 0.5, "fabric", { e: false }), B(0, 0.01, 0, fw - 0.8, 0.02, fd - 0.8, "tint", { e: false })]),
  poster: (v, fw, fd) => {
    const z0 = -fd / 2 + 0.04;
    const [w, h] = v === 1 ? [0.9, 0.62] : [0.62, 0.88];
    return def([B(0, 1.55 - h / 2 - 0.04, z0, w + 0.08, h + 0.08, 0.03, "dark")], { p: [0, 1.55, z0 + 0.02], w, h });
  },
  frame: (v, fw, fd) => {
    const z0 = -fd / 2 + 0.04;
    if (v === 1)
      return def(
        [-0.62, 0, 0.62].map((x) => B(x, 1.0, z0, 0.56, 0.86, 0.04, "gold")),
        { p: [0, 1.43, z0 + 0.025], w: 1.72, h: 0.76 },
      );
    return def([B(0, 0.95, z0, 1.7, 1.06, 0.05, "gold"), B(0, 0.6, z0 + 0.25, 1.2, 0.04, 0.02, "glowCream", { e: false, rx: 0 })], { p: [0, 1.48, z0 + 0.03], w: 1.56, h: 0.92 });
  },
  plinth: (v) =>
    v === 1
      ? def([B(0, 0, 0, 0.5, 1.15, 0.5, "light"), B(0, 1.15, 0, 0.54, 0.03, 0.54, "tint"), S(0, 1.34, 0, 0.3, "gold")], { p: [0, 0.65, 0.255], w: 0.4, h: 0.4 })
      : v === 2
        ? def([C(0, 0, 0, 0.6, 0.9, "light"), C(0, 0.9, 0, 0.64, 0.03, "tint"), B(0, 0.93, 0, 0.22, 0.32, 0.22, "tint", { ry: 0.6 })], { p: [0, 0.5, 0.31], w: 0.34, h: 0.34 })
        : def([B(0, 0, 0, 0.8, 0.5, 0.8, "light"), B(0, 0.5, 0, 0.84, 0.03, 0.84, "tint"), E(0, 0.72, 0, 0.36, 0.4, 0.36, "tint")], { p: [0, 0.27, 0.405], w: 0.5, h: 0.32 }),
  sculpture: (v) =>
    v === 0
      ? def([B(0, 0, 0, 0.5, 0.6, 0.5, "light"), S(0, 0.95, 0, 0.62, "tint"), C(0, 0.6, 0, 0.2, 0.06, "dark")])
      : v === 1
        ? def([B(0, 0, 0, 0.5, 0.3, 0.5, "dark"), B(0, 0.3, 0, 0.36, 0.36, 0.36, "tint", { ry: 0.3 }), B(0, 0.66, 0, 0.28, 0.28, 0.28, "gold", { ry: 0.9 }), B(0, 0.94, 0, 0.2, 0.2, 0.2, "light", { ry: 0.4 })])
        : def([B(0, 0, 0, 0.6, 0.2, 0.3, "dark"), C(0, 0.85, 0, 0.9, 0.08, "tint", { rx: PI / 2 }), C(0, 0.85, 0, 0.6, 0.1, "body", { rx: PI / 2, e: false }), B(0, 0.2, 0, 0.06, 0.25, 0.06, "metal", { e: false })]),
  vase: (v) => def(v === 0 ? [C(0, 0, 0, 0.34, 0.7, "tint"), C(0, 0.7, 0, 0.2, 0.12, "tint"), ...[0, 1, 2].map((i) => C((i - 1) * 0.06, 0.8, 0, 0.02, 0.5 + i * 0.1, "leaf2", { rz: (i - 1) * 0.2, e: false }))] : [B(0, 0, 0, 0.5, 0.5, 0.5, "dark"), E(0, 0.6, 0, 0.5, 0.24, 0.5, "tint"), ...[0, 1, 2].map((i) => S(Math.cos(i * 2.1) * 0.08, 0.72, Math.sin(i * 2.1) * 0.08, 0.14, "gold", { e: false }))]),
  neon: (v, fw, fd) => {
    const z0 = -fd / 2 + 0.06;
    const parts: Part[] = [B(0, 1.4, z0 - 0.02, fw - 0.3, 0.9, 0.02, "dark", { e: false })];
    const seg = (x: number, y: number, len: number, a: number) => B(x, y, z0, len, 0.05, 0.05, "glowTint", { rz: a, e: false });
    if (v === 0) parts.push(seg(0.05, 2.05, 0.5, -1.1), seg(-0.02, 1.8, 0.35, 0), seg(-0.05, 1.55, 0.5, -1.1));
    else if (v === 1) parts.push(seg(-0.14, 1.85, 0.42, 0.8), seg(0.14, 1.85, 0.42, -0.8), seg(-0.15, 1.65, 0.34, -0.8), seg(0.15, 1.65, 0.34, 0.8));
    else for (let i = 0; i < 6; i++) parts.push(seg(-0.6 + i * 0.24, 1.8 + (i % 2 ? 0.1 : -0.1), 0.28, i % 2 ? -0.7 : 0.7));
    return def(parts);
  },
  /* ------------------------------------------------ lighting ----------------------------------------------- */
  "floor-lamp": (v) =>
    v === 0
      ? def([C(-0.25, 0, 0, 0.4, 0.05, "dark"), C(-0.25, 0.05, 0, 0.04, 1.6, "metal", { e: false }), B(0, 1.75, 0, 0.6, 0.04, 0.04, "metal", { rz: -0.4, e: false }), K(0.25, 1.6, 0, 0.42, 0.26, "tint"), C(0.25, 1.58, 0, 0.3, 0.02, "glowCream", { e: false })])
      : v === 1
        ? def([B(0, 0, 0, 0.32, 0.04, 0.32, "dark"), B(0, 0.04, 0, 0.22, 1.5, 0.22, "glowCream", { e: false }), B(0, 0.04, 0, 0.26, 0.1, 0.26, "tint"), B(0, 1.5, 0, 0.26, 0.08, 0.26, "tint")])
        : def([...[0, 1, 2].map((i) => B(Math.cos(i * 2.1) * 0.18, 0, Math.sin(i * 2.1) * 0.18, 0.03, 1.4, 0.03, "wood", { rz: Math.cos(i * 2.1) * 0.15, rx: -Math.sin(i * 2.1) * 0.15, e: false })), C(0, 1.35, 0, 0.5, 0.32, "tint"), C(0, 1.34, 0, 0.42, 0.02, "glowCream", { e: false })]),
  pendant: (v) =>
    v === 0
      ? def([C(0, 2.6, 0, 0.015, 2.2, "dark", { e: false }), E(0, 2.55, 0, 0.6, 0.36, 0.6, "tint"), C(0, 2.38, 0, 0.34, 0.03, "glowCream", { e: false })])
      : def([0, 1, 2].flatMap((i) => [C(Math.cos(i * 2.1) * 0.22, 2.3 + i * 0.2, Math.sin(i * 2.1) * 0.22, 0.015, 2.4, "dark", { e: false }), S(Math.cos(i * 2.1) * 0.22, 2.25 + i * 0.2, Math.sin(i * 2.1) * 0.22, 0.2, "glowCream", { e: false }), C(Math.cos(i * 2.1) * 0.22, 2.3 + i * 0.2, Math.sin(i * 2.1) * 0.22, 0.24, 0.08, "tint")])),
  "light-column": (v) => def(v === 0 ? [B(0, 0, 0, 0.4, 0.06, 0.4, "dark"), B(0, 0.06, 0, 0.26, 2.2, 0.26, "glowTint", { e: false }), B(0, 2.26, 0, 0.4, 0.06, 0.4, "dark")] : [C(0, 0, 0, 0.44, 0.06, "dark"), C(0, 0.06, 0, 0.3, 2.2, "glowTint", { e: false }), C(0, 2.26, 0, 0.44, 0.06, "dark")]),
  spotlight: (v) =>
    v === 0
      ? def([...[0, 1, 2].map((i) => B(Math.cos(i * 2.1) * 0.2, 0, Math.sin(i * 2.1) * 0.2, 0.03, 1.5, 0.03, "metal", { rz: Math.cos(i * 2.1) * 0.15, rx: -Math.sin(i * 2.1) * 0.15, e: false })), C(0, 1.55, 0.05, 0.36, 0.5, "dark", { rx: 1.1 }), C(0, 1.66, 0.27, 0.3, 0.02, "glowCream", { rx: 1.1, e: false })])
      : def([B(-0.42, 0, 0, 0.1, 2.6, 0.1, "metal"), B(0.42, 0, 0, 0.1, 2.6, 0.1, "metal"), B(0, 2.5, 0, 0.94, 0.1, 0.1, "metal"), ...[-0.25, 0.25].flatMap((x) => [C(x, 2.2, 0.08, 0.2, 0.28, "dark", { rx: 0.9 }), C(x, 2.27, 0.2, 0.17, 0.02, "glowTint", { rx: 0.9, e: false })])]),
  "string-lights": (v, fw, fd) => {
    const z0 = -fd / 2 + 0.06;
    const parts: Part[] = [];
    const n = 14;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const x = -fw / 2 + 0.2 + t * (fw - 0.4);
      const y = 2.6 - Math.sin(t * PI) * 0.35;
      parts.push(v === 1 ? K(x, y - 0.22, z0, 0.18, 0.2, i % 2 ? "glowTint" : "glowGold", { rx: PI, e: false }) : S(x, y - 0.06, z0, 0.1, i % 3 === 0 ? "glowGold" : "glowCream", { e: false }));
      if (i < n - 1) parts.push(B(x + (fw - 0.4) / (n - 1) / 2, y, z0, (fw - 0.4) / (n - 1), 0.012, 0.012, "dark", { rz: (Math.sin(((i + 1) / (n - 1)) * PI) - Math.sin(t * PI)) * -2.5, e: false }));
    }
    return def(parts);
  },
  /* ------------------------------------------------ tech --------------------------------------------------- */
  screen: (v, fw, fd) => {
    const z0 = -fd / 2 + 0.05;
    if (v === 1) {
      const parts: Part[] = [B(0, 0.6, z0, fw - 0.1, 1.9, 0.08, "dark")];
      return def(parts, { p: [0, 1.55, z0 + 0.045], w: fw - 0.2, h: 1.8 });
    }
    return def([B(0, 1.0, z0, fw - 0.2, 1.06, 0.07, "dark"), B(0, 0.92, z0 + 0.06, fw - 0.6, 0.03, 0.08, "glow", { e: false })], { p: [0, 1.53, z0 + 0.04], w: fw - 0.32, h: 0.94 });
  },
  "tv-stand": (v, fw) =>
    v === 1
      ? def([B(0, 0, 0, 0.9, 0.08, 0.5, "dark"), B(0, 0.08, 0, 0.8, 2.0, 0.16, "tint")], { p: [0, 1.25, 0.085], w: 0.68, h: 1.2, ry: 0 })
      : def([B(0, 0, 0, fw - 0.6, 0.06, 0.5, "dark"), B(-0.3, 0.06, 0, 0.06, 0.9, 0.06, "metal", { e: false }), B(0.3, 0.06, 0, 0.06, 0.9, 0.06, "metal", { e: false }), B(0, 0.9, 0, fw - 0.3, 0.9, 0.08, "dark")], { p: [0, 1.35, 0.045], w: fw - 0.42, h: 0.8 }),
  monitor: (v, fw) => {
    const parts: Part[] = [B(0, 0.74, 0.05, fw - 0.2, 0.05, 0.7, "wood"), ...legs(fw - 0.25, 0.65, 0.74, "dark"), ...chairAt(0, 0.65, PI, "tint", "dark")];
    if (v === 1) parts.push(B(-0.5, 0.79, -0.15, 0.04, 0.2, 0.04, "dark", { e: false }), B(-0.5, 0.96, -0.17, 0.6, 0.36, 0.04, "dark", { ry: 0.2 }), B(-0.5, 0.985, -0.145, 0.54, 0.31, 0.01, "screen", { ry: 0.2, e: false }));
    parts.push(B(v === 1 ? 0.3 : 0, 0.79, -0.15, 0.04, 0.2, 0.04, "dark", { e: false }), B(v === 1 ? 0.3 : 0, 0.94, -0.17, 0.74, 0.44, 0.04, "dark"), B(0, 0.79, 0.12, 0.44, 0.02, 0.14, "light", { e: false }));
    return def(parts, { p: [v === 1 ? 0.3 : 0, 1.16, -0.145], w: 0.68, h: 0.38 });
  },
  projector: (v, fw, fd) => {
    const z0 = -fd / 2 + 0.05;
    const w = fw - 0.4;
    return def(v === 0 ? [C(0, 3.05, z0, 0.12, w + 0.2, "dark", { rz: PI / 2 }), B(0, 1.1, z0 + 0.01, w, 1.9, 0.01, "light", { e: false }), B(0, 1.05, z0, w, 0.04, 0.04, "dark")] : [B(0, 1.0, z0, w + 0.2, 2.1, 0.06, "dark")], { p: [0, 2.05, z0 + 0.04], w: w - 0.16, h: 1.7 });
  },
  "server-rack": (v) => {
    const parts: Part[] = [];
    const n = v === 1 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? 0 : (i - 0.5) * 0.45;
      parts.push(B(x, 0, 0, 0.44, 2.0, 0.7, "dark"));
      for (let k = 0; k < 9; k++) parts.push(B(x, 0.15 + k * 0.2, 0.355, 0.36, 0.12, 0.01, k % 3 === 0 ? "body" : "light", { e: false }), B(x + 0.13, 0.19 + k * 0.2, 0.362, 0.04, 0.03, 0.01, (k + i) % 2 ? "glow" : "glowGold", { e: false }));
    }
    return def(parts);
  },
  kiosk: (v) =>
    v === 0
      ? def([B(0, 0, 0, 0.6, 0.08, 0.4, "dark"), B(0, 0.08, 0, 0.52, 1.7, 0.18, "tint"), B(0, 1.78, 0, 0.52, 0.06, 0.18, "glow", { e: false })], { p: [0, 1.22, 0.095], w: 0.42, h: 0.74 })
      : def([C(0, 0, 0, 0.44, 0.05, "dark"), C(0, 0.05, 0, 0.07, 1.0, "metal", { e: false }), B(0, 1.05, 0, 0.5, 0.36, 0.05, "dark", { rx: -0.6 })], { p: [0, 1.1, 0.035], w: 0.44, h: 0.3, rx: -0.6 }),
  podium: (v) =>
    v === 0
      ? def([B(0, 0, 0, 0.64, 1.05, 0.46, "tint"), B(0, 1.05, -0.02, 0.7, 0.05, 0.54, "dark", { rx: -0.25 }), B(0, 0.5, 0.235, 0.4, 0.06, 0.01, "glowGold", { e: false }), C(0.2, 1.1, -0.1, 0.02, 0.3, "metal", { rx: 0.5, e: false }), S(0.2, 1.36, 0.02, 0.06, "dark", { e: false })])
      : def([C(0, 0, 0, 0.36, 0.04, "dark"), C(0, 0.04, 0, 0.03, 1.4, "metal", { e: false }), C(0, 1.44, 0.04, 0.025, 0.3, "metal", { rx: 0.7, e: false }), E(0, 1.62, 0.17, 0.08, 0.13, 0.08, "dark", { rx: 0.7 })]),
  "camera-rig": (v) =>
    v === 0
      ? def([...[0, 1, 2].map((i) => B(Math.cos(i * 2.1) * 0.22, 0, Math.sin(i * 2.1) * 0.22, 0.03, 1.4, 0.03, "metal", { rz: Math.cos(i * 2.1) * 0.16, rx: -Math.sin(i * 2.1) * 0.16, e: false })), B(0, 1.4, 0, 0.32, 0.2, 0.22, "dark"), C(0, 1.5, 0.15, 0.13, 0.18, "dark", { rx: PI / 2 }), S(0.12, 1.58, -0.04, 0.03, "glowTint", { e: false })])
      : def([C(0, 0, 0, 0.4, 0.04, "dark"), C(0, 0.04, 0, 0.03, 1.5, "metal", { e: false }), C(0, 1.66, 0, 0.6, 0.06, "glowCream", { rx: PI / 2, e: false }), C(0, 1.66, -0.01, 0.4, 0.08, "dark", { rx: PI / 2, e: false })]),
  speaker: (v) =>
    v === 0
      ? def([B(0, 0, 0, 0.42, 1.3, 0.4, "dark"), C(0, 0.4, 0.2, 0.3, 0.03, "body", { rx: PI / 2 }), C(0, 0.85, 0.2, 0.2, 0.03, "body", { rx: PI / 2 }), C(0, 1.12, 0.2, 0.1, 0.03, "tint", { rx: PI / 2 }), B(0, 0.08, 0.205, 0.3, 0.02, 0.01, "glowTint", { e: false })])
      : def([...[-0.24, 0.24].flatMap((x) => [B(x, 0, 0, 0.06, 0.8, 0.06, "metal", { e: false }), B(x, 0.8, 0, 0.3, 0.46, 0.3, "dark"), C(x, 0.96, 0.15, 0.18, 0.02, "body", { rx: PI / 2, e: false })])]),
  "dj-booth": (v, fw) => {
    const w = fw - 0.2;
    return def([B(0, 0, 0, w, 1.0, 0.7, "tint"), B(0, 1.0, 0, w + 0.06, 0.05, 0.76, "dark"), B(0, 0.25, 0.355, w - 0.2, 0.05, 0.01, "glow", { e: false }), B(0, 0.5, 0.355, w - 0.4, 0.05, 0.01, "glowTint", { e: false }), ...(v === 0 ? [C(-0.5, 1.05, 0, 0.42, 0.04, "body"), C(0.5, 1.05, 0, 0.42, 0.04, "body"), C(-0.5, 1.09, 0, 0.1, 0.01, "glowTint", { e: false }), C(0.5, 1.09, 0, 0.1, 0.01, "glowTint", { e: false })] : [B(0, 1.05, 0, 1.0, 0.06, 0.4, "body"), ...[0, 1, 2, 3, 4, 5].map((i) => B(-0.4 + i * 0.16, 1.11, 0.05, 0.05, 0.02, 0.18, i % 2 ? "glowGold" : "glow", { e: false }))]), B(0, 1.05, -0.25, 0.5, 0.3, 0.03, "dark", { rx: -0.3 })]);
  },
  /* ------------------------------------------------ hospitality -------------------------------------------- */
  "coffee-bar": (v, fw) => {
    const w = fw - 0.15;
    const parts: Part[] = [B(0, 0, 0, w, 1.05, 0.62, "tint"), B(0, 1.05, 0.02, w + 0.06, 0.06, 0.7, "wood"), B(0, 0.1, 0.315, w - 0.2, 0.04, 0.01, "glow", { e: false })];
    if (v === 0) parts.push(B(-0.7, 1.11, -0.05, 0.6, 0.48, 0.45, "metal"), B(-0.7, 1.4, 0.18, 0.5, 0.06, 0.02, "glowGold", { e: false }), C(-0.85, 1.11, 0.12, 0.1, 0.1, "light", { e: false }), C(-0.55, 1.11, 0.12, 0.1, 0.1, "light", { e: false }), B(0.6, 1.11, 0, 0.7, 0.02, 0.4, "dark", { e: false }));
    for (let i = 0; i < 3; i++) parts.push(C(0.35 + i * 0.22, 1.11, -0.1, 0.11, 0.13, i % 2 ? "paper" : "light", { e: false }));
    for (let i = 0; i < 3; i++) parts.push(C(-w / 2 + 0.6 + i * 0.75, 0, 0.85, 0.36, 0.05, "dark", { e: false }), C(-w / 2 + 0.6 + i * 0.75, 0.05, 0.85, 0.05, 0.7, "metal", { e: false }), C(-w / 2 + 0.6 + i * 0.75, 0.75, 0.85, 0.36, 0.06, "wood"));
    if (v === 1) parts.push(...[0, 1, 2, 3, 4].map((i) => C(-0.9 + i * 0.16, 1.11, -0.15, 0.08, 0.3, i % 2 ? "glowGold" : "glass", { e: false })));
    return def(parts);
  },
  fridge: (v) => def(v === 0 ? [B(0, 0, 0, 0.7, 1.95, 0.65, "dark"), B(0, 0.1, 0.33, 0.6, 1.75, 0.01, "glass", { e: false }), ...[0.5, 0.9, 1.3].map((y) => B(0, y, 0.25, 0.56, 0.02, 0.01, "glowCream", { e: false })), ...[0, 1, 2, 3].flatMap((i) => [0.53, 0.93, 1.33].map((y) => C(-0.21 + i * 0.14, y, 0.15, 0.08, 0.26, i % 2 ? "tint" : "glowTint", { e: false })))] : [B(0, 0, 0, 0.7, 0.85, 0.55, "tint"), B(0, 0.85, 0, 0.72, 0.05, 0.57, "light"), B(0, 0.6, 0.28, 0.4, 0.04, 0.01, "glow", { e: false })]),
  "water-cooler": (v) => def(v === 0 ? [B(0, 0, 0, 0.36, 1.05, 0.36, "light"), C(0, 1.05, 0, 0.3, 0.42, "glass"), C(0, 1.05, 0, 0.26, 0.3, "glowTint", { e: false }), B(0, 0.7, 0.19, 0.16, 0.06, 0.03, "dark", { e: false })] : [B(0, 0, 0, 0.5, 0.9, 0.4, "dark"), B(0, 0.9, 0, 0.52, 0.04, 0.42, "metal"), C(0, 0.94, 0, 0.03, 0.3, "metal", { e: false })]),
  "cafe-set": (v) => {
    const parts: Part[] = [C(0, 0.72, 0, 0.8, 0.04, "wood"), C(0, 0.04, 0, 0.06, 0.68, "metal", { e: false }), C(0, 0, 0, 0.44, 0.04, "dark"), C(0.1, 0.76, 0.05, 0.08, 0.09, "paper", { e: false })];
    const n = v === 1 ? 4 : 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2 + (n === 2 ? PI / 4 : PI / 4);
      parts.push(...chairAt(Math.cos(a) * 0.62, Math.sin(a) * 0.62, -a - PI / 2, "tint", "metal"));
    }
    return def(parts);
  },
  /* ------------------------------------------------ work --------------------------------------------------- */
  whiteboard: (v, fw, fd) => {
    if (v === 1) return def([B(-0.7, 0, 0, 0.05, 1.9, 0.5, "metal", { e: false }), B(0.7, 0, 0, 0.05, 1.9, 0.5, "metal", { e: false }), B(0, 0.75, 0, 1.6, 1.1, 0.05, "light"), ...[0, 1, 2, 3].map((i) => C(-0.7 + (i % 2) * 1.4, 0, -0.2 + Math.floor(i / 2) * 0.4, 0.08, 0.06, "dark", { e: false }))], { p: [0, 1.3, 0.03], w: 1.5, h: 1.0 });
    const z0 = -fd / 2 + 0.04;
    return def([B(0, 0.8, z0, fw - 0.2, 1.2, 0.04, "light"), B(0, 0.76, z0 + 0.06, fw - 0.4, 0.04, 0.1, "metal", { e: false }), B(-0.3, 0.8, z0 + 0.1, 0.12, 0.03, 0.03, "tint", { e: false })], { p: [0, 1.42, z0 + 0.025], w: fw - 0.35, h: 1.08 });
  },
  kanban: (v, fw, fd) => {
    const z0 = -fd / 2 + 0.04;
    const w = fw - 0.2;
    const parts: Part[] = [B(0, 0.85, z0, w, 1.2, 0.04, "body")];
    for (let c = 0; c < 3; c++) {
      const x = -w / 2 + (w / 3) * (c + 0.5);
      if (v === 1) parts.push(B(x, 1.92, z0 + 0.03, w / 3 - 0.08, 0.06, 0.01, c === 0 ? "glow" : c === 1 ? "glowGold" : "glowCream", { e: false }));
      for (let r = 0; r < 4 - c; r++) parts.push(B(x + ((r % 2) - 0.5) * 0.18, 1.7 - r * 0.24, z0 + 0.03, 0.15, 0.15, 0.01, (r + c) % 3 === 0 ? "gold" : (r + c) % 3 === 1 ? "tint" : "paper", { e: false, rz: ((r * 7 + c) % 5 - 2) * 0.04 }));
    }
    return def(parts);
  },
  printer: (v) => def(v === 0 ? [B(0, 0, 0, 0.6, 0.7, 0.5, "light"), B(0, 0.7, 0, 0.6, 0.25, 0.5, "body"), B(0, 0.95, 0, 0.5, 0.02, 0.4, "paper", { e: false }), B(0.2, 0.9, 0.255, 0.1, 0.03, 0.01, "glow", { e: false })] : [B(0, 0, 0, 0.6, 0.6, 0.6, "dark"), B(0, 0.6, 0, 0.6, 0.6, 0.6, "glass"), B(0, 0.6, 0, 0.5, 0.02, 0.5, "metal", { e: false }), C(0, 0.62, 0, 0.22, 0.2, "tint", { e: false }), B(0, 1.15, 0, 0.1, 0.06, 0.1, "glowTint", { e: false })]),
  /* ------------------------------------------------ fun ---------------------------------------------------- */
  arcade: (v) =>
    v === 0
      ? def([B(0, 0, 0, 0.72, 1.85, 0.75, "tint"), B(0, 0.95, 0.38, 0.72, 0.12, 0.22, "dark", { rx: -0.3 }), B(0, 1.75, 0.15, 0.72, 0.22, 0.45, "dark"), B(0, 1.79, 0.38, 0.6, 0.14, 0.01, "glowGold", { e: false }), S(-0.15, 1.05, 0.45, 0.06, "glowTint", { e: false }), S(0.12, 1.04, 0.44, 0.04, "glowGold", { e: false }), S(0.22, 1.04, 0.44, 0.04, "glow", { e: false })], { p: [0, 1.33, 0.3], w: 0.56, h: 0.46, rx: -0.12 })
      : def([B(0, 0, 0, 0.6, 0.7, 0.6, "tint"), B(0, 0.7, 0, 0.7, 0.04, 0.7, "dark"), ...chairAt(0, 0.7, PI, "tint", "dark").slice(0, 2)], { p: [0, 0.73, 0], w: 0.5, h: 0.5, rx: -PI / 2 }),
  "ping-pong": () => def([B(0, 0.74, 0, 2.6, 0.05, 1.5, "tint"), B(0, 0.79, 0, 0.02, 0.15, 1.6, "light", { e: false }), B(0, 0.792, 0, 2.6, 0.003, 0.02, "light", { e: false }), ...legs(2.3, 1.3, 0.74, "dark", 0.06, 0.1), S(0.6, 0.85, 0.2, 0.05, "glowCream", { e: false })]),
  foosball: (_v, fw) => {
    const parts: Part[] = [B(0, 0.55, 0, 1.3, 0.35, 0.8, "tint"), B(0, 0.88, 0, 1.2, 0.02, 0.7, "leaf", { e: false }), ...legs(1.2, 0.7, 0.55, "dark", 0.07, 0.02)];
    for (let i = 0; i < 6; i++) parts.push(C(-0.5 + i * 0.2, 0.84, 0, 0.025, 1.2, "metal", { rx: PI / 2, e: false }), B(-0.5 + i * 0.2, 0.75, 0, 0.04, 0.12, 0.04, i % 2 ? "gold" : "light", { e: false }));
    return def(parts.filter(() => fw > 0));
  },
  "gaming-setup": (v, fw) =>
    v === 0
      ? def([B(0, 0.74, -0.05, fw - 0.2, 0.05, 0.7, "dark"), ...legs(fw - 0.3, 0.6, 0.74, "dark"), B(0, 0.79, -0.25, 1.1, 0.5, 0.05, "dark", { ry: 0 }), B(0, 0.82, -0.22, 1.02, 0.44, 0.01, "screen", { e: false }), B(0, 0.745, 0.28, fw - 0.3, 0.02, 0.02, "glowTint", { e: false }), B(0.75, 0.79, -0.1, 0.22, 0.45, 0.45, "body"), B(0.75, 0.8, 0.13, 0.02, 0.4, 0.01, "glow", { e: false }), B(0, 0, 0.65, 0.6, 0.5, 0.6, "tint"), B(0, 0.5, 0.88, 0.6, 0.85, 0.14, "tint", { rx: 0.1 })])
      : def([B(0, 0, -0.3, fw - 0.4, 0.5, 0.36, "dark"), B(0, 0.5, -0.38, 1.6, 0.9, 0.06, "dark"), B(0, 0.08, -0.115, fw - 0.6, 0.03, 0.01, "glowTint", { e: false }), B(0, 0, 0.35, fw - 0.4, 0.4, 0.4, "tint")], { p: [0, 0.95, -0.345], w: 1.5, h: 0.82 }),
  "photo-wall": (v, fw, fd) => {
    const z0 = -fd / 2 + 0.06;
    const w = fw - 0.2;
    const parts: Part[] = [B(0, 0, z0, w, 2.4, 0.1, v === 0 ? "dark" : "tint")];
    if (v === 0) for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) parts.push(B(-w / 2 + 0.4 + i * ((w - 0.8) / 3), 0.5 + j * 0.65, z0 + 0.06, 0.28, 0.28, 0.01, (i + j) % 2 ? "gold" : "tint", { e: false }));
    else parts.push(B(0, 2.3, z0 + 0.07, w - 0.2, 0.04, 0.01, "glowGold", { e: false }), C(0.6, 0, z0 + 1.2, 0.2, 0.04, "dark"), B(0, 0, z0 + 0.8, w - 0.4, 0.01, 1.1, "fabric", { e: false }));
    return def(parts);
  },
  /* ------------------------------------------------ structure ---------------------------------------------- */
  partition: (v, fw) => {
    const w = fw - 0.04;
    if (v === 1) return def([B(0, 0, 0, w, 0.08, 0.1, "dark"), B(0, 2.3, 0, w, 0.06, 0.1, "dark"), B(-w / 2, 0, 0, 0.06, 2.36, 0.1, "dark"), B(w / 2, 0, 0, 0.06, 2.36, 0.1, "dark"), B(0, 0.08, 0, w - 0.1, 2.22, 0.02, "glass", { e: false }), B(0, 1.1, 0.02, w - 0.1, 0.04, 0.01, "glowTint", { e: false })]);
    if (v === 2) return def([B(0, 0, 0, w, 0.06, 0.2, "dark"), ...Array.from({ length: 9 }, (_, i) => B(-w / 2 + 0.06 + i * ((w - 0.12) / 8), 0.06, 0, 0.06, 2.3, 0.14, "wood", { e: false })), B(0, 2.36, 0, w, 0.05, 0.2, "dark")]);
    return def([B(0, 0, 0, w, 2.4, 0.14, "tint"), B(0, 0, 0, w + 0.02, 0.1, 0.16, "dark")]);
  },
  column: (v) => def(v === 0 ? [B(0, 0, 0, 0.6, 0.12, 0.6, "dark"), B(0, 0.12, 0, 0.5, 4.8, 0.5, "body")] : [C(0, 0, 0, 0.66, 0.12, "dark"), C(0, 0.12, 0, 0.52, 4.8, "body"), C(0, 2.2, 0, 0.54, 0.05, "glowTint", { e: false })]),
  stage: (v, fw, fd) =>
    v === 1
      ? def([B(0, 0, 0, fw - 0.1, 0.25, fd - 0.1, "tint"), B(0, 0.25, -0.3, fw - 0.5, 0.25, fd - 0.7, "tint"), B(0, 0.02, fd / 2 - 0.04, fw - 0.2, 0.03, 0.01, "glow", { e: false }), B(0, 0.27, fd / 2 - 0.36, fw - 0.6, 0.03, 0.01, "glowGold", { e: false })])
      : def([B(0, 0, 0, fw - 0.1, 0.35, fd - 0.1, "tint"), B(0, 0.35, 0, fw - 0.2, 0.02, fd - 0.2, "wood", { e: false }), B(0, 0.04, fd / 2 - 0.04, fw - 0.2, 0.04, 0.01, "glow", { e: false }), B(-0.5, 0, fd / 2 + 0.1, 1.0, 0.17, 0.3, "dark")]),
  steps: (_v, fw, fd) => {
    const parts: Part[] = [];
    for (let i = 0; i < 3; i++) parts.push(B(0, 0, -fd / 2 + 0.05 + i * ((fd - 0.1) / 3) + (fd - 0.1) / 6, fw - 0.1, 0.42 * (3 - i), (fd - 0.1) / 3, i % 2 ? "wood" : "tint"));
    parts.push(B(0, 0.42, fd / 2 - 0.3, fw - 0.6, 0.02, 0.01, "glow", { e: false }));
    return def(parts);
  },
};
