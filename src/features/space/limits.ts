/**
 * Lane N — per-plan limits for the brand's space (client-safe; the server enforces the same table).
 * Plans are simulated (Lane D2's subscriptions); an unpaid account edits with Starter limits but
 * cannot save until the listing is paid (core assertCanBuild).
 */
export type SpacePlan = "starter" | "pro" | "flagship";

export type SpaceLimits = {
  plan: SpacePlan;
  label: string;
  placements: number;
  screens: number;
  hotspots: number;
  customModel: boolean;
  /** Plot footprint in cells (Flagship = 2x2). */
  plot: 1 | 2;
};

export const SPACE_LIMITS: Record<SpacePlan, SpaceLimits> = {
  starter: { plan: "starter", label: "Starter", placements: 12, screens: 1, hotspots: 3, customModel: false, plot: 1 },
  pro: { plan: "pro", label: "Pro", placements: 60, screens: 4, hotspots: 12, customModel: true, plot: 1 },
  flagship: { plan: "flagship", label: "Flagship", placements: 200, screens: 12, hotspots: 24, customModel: true, plot: 2 },
};

export function limitsFor(plan: string | null | undefined): SpaceLimits {
  return SPACE_LIMITS[(plan as SpacePlan) in SPACE_LIMITS ? (plan as SpacePlan) : "starter"];
}

/** The next plan up that lifts a given limit (for upsell copy). */
export function upgradeFor(plan: SpacePlan, what: "placements" | "screens" | "hotspots" | "customModel"): SpaceLimits | null {
  const order: SpacePlan[] = ["starter", "pro", "flagship"];
  const cur = SPACE_LIMITS[plan];
  for (const p of order.slice(order.indexOf(plan) + 1)) {
    const l = SPACE_LIMITS[p];
    if (what === "customModel" ? l.customModel && !cur.customModel : l[what] > cur[what]) return l;
  }
  return null;
}

export const MEDIA_LIMITS = {
  imageBytes: 1.5 * 1024 * 1024,
  modelBytes: 3 * 1024 * 1024,
  modelTris: 60_000,
  modelTexturePx: 2048,
} as const;
