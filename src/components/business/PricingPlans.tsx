"use client";
import { ButtonLink } from "@/components/ui/Button";
import { PlanCards } from "./PlanCards";

/** Public pricing cards: every button leads into the (simulated) checkout in the member area. */
export function PricingPlans({ signedIn }: { signedIn: boolean }) {
  return (
    <PlanCards
      action={(p) => {
        const target = `/dashboard/plan?plan=${p.id}`;
        const href = signedIn ? target : `/signup?next=${encodeURIComponent(target)}`;
        return (
          <ButtonLink href={href} variant={p.recommended ? "primary" : "outline"} size="lg" className="w-full">
            {p.id === "starter" ? "Open your room" : `Choose ${p.name}`}
          </ButtonLink>
        );
      }}
    />
  );
}
