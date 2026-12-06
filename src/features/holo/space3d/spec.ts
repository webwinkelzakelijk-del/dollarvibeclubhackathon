/**
 * R-1 — default BrandSpaceSpec from a live room (R-2's saved spec overrides any field) + the S / M / L presets.
 * No three.js here.
 */
import type { LiveRoom } from "@/lib/rooms";
import type { BrandSpaceSpec, SpaceSize, ZoneKind } from "./types";

/** zone slots per preset: [kind, col, row, colSpan]; the lobby always sits on the front row (entrance) */
export type Preset = { size: SpaceSize; zone: number; cols: number; rows: number; slots: Array<{ kind: ZoneKind; c: number; r: number; w?: number }> };

export const PRESETS: Record<SpaceSize, Preset> = {
  // Starter: 16 x 16 m, 4 zones
  S: {
    size: "S",
    zone: 8,
    cols: 2,
    rows: 2,
    slots: [
      { kind: "meeting", c: 0, r: 0 },
      { kind: "showcase", c: 1, r: 0 },
      { kind: "lounge", c: 0, r: 1 },
      { kind: "lobby", c: 1, r: 1 },
    ],
  },
  // Pro: 25.5 x 17 m, 6 zones with a stage
  M: {
    size: "M",
    zone: 8.5,
    cols: 3,
    rows: 2,
    slots: [
      { kind: "meeting", c: 0, r: 0 },
      { kind: "stage", c: 1, r: 0 },
      { kind: "showcase", c: 2, r: 0 },
      { kind: "lounge", c: 0, r: 1 },
      { kind: "lobby", c: 1, r: 1 },
      { kind: "showcase", c: 2, r: 1 },
    ],
  },
  // Flagship: 27 x 27 m, a wide stage, two meeting rooms, gallery
  L: {
    size: "L",
    zone: 9,
    cols: 3,
    rows: 3,
    slots: [
      { kind: "stage", c: 0, r: 0, w: 2 },
      { kind: "meeting", c: 2, r: 0 },
      { kind: "meeting", c: 0, r: 1 },
      { kind: "showcase", c: 1, r: 1 },
      { kind: "lounge", c: 2, r: 1 },
      { kind: "showcase", c: 0, r: 2 },
      { kind: "lobby", c: 1, r: 2 },
      { kind: "lounge", c: 2, r: 2 },
    ],
  },
};

export const sizeForPlan = (plan?: string | null): SpaceSize | null => (plan === "flagship" ? "L" : plan === "pro" ? "M" : plan === "starter" ? "S" : null);

/** ?spacesize=S|M|L (reviews, frame strips) */
function sizeParam(): SpaceSize | null {
  try {
    const v = new URLSearchParams(window.location.search).get("spacesize")?.toUpperCase();
    return v === "S" || v === "M" || v === "L" ? v : null;
  } catch {
    return null;
  }
}

export function resolveSize(spec: BrandSpaceSpec, gold: boolean): SpaceSize {
  return sizeParam() ?? spec.size ?? sizeForPlan(spec.plan) ?? (gold ? "M" : "S");
}

const http = (u?: string | null) => (u && /^https?:\/\//i.test(u) ? u : undefined);

export function specFromRoom(room: LiveRoom | null, slug: string): BrandSpaceSpec {
  const p = room?.profile;
  const screens: NonNullable<BrandSpaceSpec["screens"]> = [];
  const products: NonNullable<BrandSpaceSpec["products"]> = [];
  for (const s of p?.space?.screens ?? []) {
    if (s.kind === "product") products.push({ id: s.id, title: s.title ?? "Product", price: s.price, link: http(s.link) });
    else screens.push({ slot: "lobby", kind: s.kind === "youtube" ? "video" : s.kind, src: s.src, title: s.title, body: s.body, link: http(s.link) });
  }
  for (const h of p?.space?.hotspots ?? []) if (h.kind === "product") products.push({ id: h.id, title: h.label, price: h.price, link: http(h.url) });
  if (!products.length && p) {
    products.push({ id: "cta", title: p.cta?.label ?? p.name, price: p.price, link: http(p.cta?.url) ?? http(p.website) });
    for (const w of p.featuredWork ?? []) products.push({ id: `fw-${products.length}`, title: (w as { title?: string }).title ?? "Featured", link: http((w as { url?: string }).url) });
  }
  const posters = (p?.featuredWork ?? []).slice(0, 4).map((w) => ({ title: (w as { title?: string }).title ?? "", link: http((w as { url?: string }).url) }));
  return {
    name: p?.name ?? slug,
    sign: (p?.building?.signText ?? p?.name ?? slug).toUpperCase().slice(0, 24),
    logo: p?.brand?.logo,
    colors: { primary: p?.building?.facade ?? p?.brand?.primary, accent: p?.building?.accent ?? p?.brand?.accent },
    screens,
    products: products.slice(0, 8),
    posters,
    plants: true,
  };
}

/** a saved spec (R-2) laid over the room's defaults */
export function mergeSpec(base: BrandSpaceSpec, over: BrandSpaceSpec | null | undefined): BrandSpaceSpec {
  if (!over) return base;
  const out: BrandSpaceSpec = { ...base };
  for (const k of Object.keys(over) as Array<keyof BrandSpaceSpec>) {
    const v = over[k];
    if (v === undefined) continue;
    if (k === "colors") out.colors = { ...base.colors, ...(v as BrandSpaceSpec["colors"]) };
    else (out as Record<string, unknown>)[k] = v;
  }
  return out;
}
