import type { Space } from "@/lib/profile";
import type { Anchor } from "../library";

/** Lane N — editor history (undo/redo with transient drag updates). */
export type Hist = { cur: Space; past: Space[]; future: Space[]; pending: Space | null };
export type HistAction =
  | { type: "commit"; space: Space }
  | { type: "live"; space: Space }
  | { type: "settle" }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "reset"; space: Space };

const MAX = 80;

export function histReducer(h: Hist, a: HistAction): Hist {
  switch (a.type) {
    case "commit": {
      const before = h.pending ?? h.cur;
      if (JSON.stringify(before) === JSON.stringify(a.space)) return { ...h, cur: a.space, pending: null };
      return { cur: a.space, past: [...h.past, before].slice(-MAX), future: [], pending: null };
    }
    case "live":
      return { ...h, cur: a.space, pending: h.pending ?? h.cur };
    case "settle":
      if (!h.pending) return h;
      return { cur: h.cur, past: [...h.past, h.pending].slice(-MAX), future: [], pending: null };
    case "undo": {
      if (!h.past.length) return h;
      const prev = h.past[h.past.length - 1];
      return { cur: prev, past: h.past.slice(0, -1), future: [h.cur, ...h.future].slice(0, MAX), pending: null };
    }
    case "redo": {
      if (!h.future.length) return h;
      const [next, ...rest] = h.future;
      return { cur: next, past: [...h.past, h.cur].slice(-MAX), future: rest, pending: null };
    }
    case "reset":
      return { cur: a.space, past: [], future: [], pending: null };
  }
}

let n = 0;
export const newId = (p: string) => `${p}${Date.now().toString(36).slice(-5)}${(n++).toString(36)}`;

type Placement = Space["placements"][number];

/** A free spot for a new object on an anchor (spreads objects instead of stacking them). */
export function freeSpot(space: Space, anchor: Anchor): Pick<Placement, "x" | "z" | "y" | "rotY"> {
  const used = space.placements.filter((p) => p.anchor === anchor);
  const cands: Pick<Placement, "x" | "z" | "y" | "rotY">[] = [];
  if (anchor === "plot") {
    for (const t of [0.5, 0.25, 0.75, 0.1, 0.9, 0.375, 0.625]) {
      cands.push({ x: t, z: 0.95, y: 0, rotY: 0 });
      cands.push({ x: 0.95, z: t, y: 0, rotY: 90 });
    }
    cands.push({ x: 0.95, z: 0.95, y: 0, rotY: 45 });
  } else if (anchor === "roof") {
    for (const x of [0.5, 0.25, 0.75]) for (const z of [0.5, 0.25, 0.75]) cands.push({ x, z, y: 0, rotY: 0 });
  } else {
    for (const y of [0.3, 0.46, 0.14]) for (const x of [0.5, 0.25, 0.75]) cands.push({ x, z: 0.5, y, rotY: 0 });
  }
  let best = cands[0];
  let bestD = -1;
  for (const c of cands) {
    const d = used.length ? Math.min(...used.map((p) => Math.hypot(p.x - c.x, (anchor.startsWith("facade") ? (p.y - (c.y ?? 0)) * 2 : p.z - c.z)))) : 9;
    if (d > bestD + 1e-6) {
      best = c;
      bestD = d;
    }
  }
  return best;
}

export const BRAND_SWATCHES = (primary: string, accent?: string | null) =>
  Array.from(new Set([primary, accent ?? "#F2C06B", "#FFFFFF", "#F2C06B", "#72C6BD", "#E5322D", "#7C5CFF", "#22C55E"].map((c) => c.toUpperCase())));
