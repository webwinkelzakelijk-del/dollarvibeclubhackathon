/**
 * Business plans + plot tiers (client-safe, no server imports).
 * All payments in Vibe Tribe are SIMULATED — no real money moves.
 */
import type { PlanId } from "@/db/schema";
export type { PlanId };

export type Plan = {
  id: PlanId;
  name: string;
  price: string;
  cadence: string;
  amountCents: number;
  blurb: string;
  features: string[];
  recommended?: boolean;
};

export const PLANS: Plan[] = [
  {
    id: "starter",
    name: "Starter",
    price: "$10",
    cadence: "one-time",
    amountCents: 1000,
    blurb: "Your storefront on the map.",
    features: ["1 room on the world map", "Public profile with call-to-action", "Build with MCP, API key or PNG upload", "Standard plot, placed by the curators"],
  },
  {
    id: "pro",
    name: "Pro",
    price: "$29",
    cadence: "/month",
    amountCents: 2900,
    blurb: "For businesses that want to grow here.",
    recommended: true,
    features: ["Everything in Starter", "Choose a prime plot near the plaza", "Visitor analytics", "Lead form on your profile", "Launch events", "Verified badge"],
  },
  {
    id: "flagship",
    name: "Flagship",
    price: "$199",
    cadence: "/month",
    amountCents: 19900,
    blurb: "A landmark presence in the district.",
    features: ["Everything in Pro", "2×2 flagship plot", "Plaza billboard slot", "Sponsored tour stop", "Custom domain"],
  },
];

export const planById = (id: PlanId | null | undefined): Plan | undefined => PLANS.find((p) => p.id === id);
export const PLAN_RANK: Record<PlanId, number> = { starter: 1, pro: 2, flagship: 3 };
export const isProOrAbove = (plan: PlanId | null | undefined) => !!plan && PLAN_RANK[plan] >= 2;

/* ------------------------------- plot tiers ------------------------------- */

export type PlotTier = "prime" | "central" | "standard";

export const TIERS: Record<PlotTier, { label: string; price: string; priceCents: number; color: string; note: string }> = {
  prime: { label: "Prime", price: "$49", priceCents: 4900, color: "#F2C06B", note: "Directly on the plaza" },
  central: { label: "Central", price: "$19", priceCents: 1900, color: "#72C6BD", note: "One plot from the plaza" },
  standard: { label: "Standard", price: "Included", priceCents: 0, color: "#9AA8B5", note: "Further out" },
};

/** Ring distance from the 2×2 plaza at cells (0..1, 0..1): 1 = touching it (edge or corner). */
export function plazaRing(x: number, y: number): number {
  const dx = x < 0 ? -x : x > 1 ? x - 1 : 0;
  const dy = y < 0 ? -y : y > 1 ? y - 1 : 0;
  return Math.max(dx, dy);
}

export function plotTier(x: number, y: number): PlotTier {
  const r = plazaRing(x, y);
  return r <= 1 ? "prime" : r === 2 ? "central" : "standard";
}
