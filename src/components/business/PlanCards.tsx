"use client";
import type { ReactNode } from "react";
import { cx } from "@/components/ui/cx";
import { PLAN_RANK, PLANS, type Plan, type PlanId } from "@/lib/business/plans";

export function Check({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={cx("h-4 w-4 shrink-0", className)} aria-hidden>
      <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The three plans as cards (concept 19). `action(plan)` renders each card's button. */
export function PlanCards({ current, action, className }: { current?: PlanId | null; action: (p: Plan, state: "current" | "upgrade" | "downgrade") => ReactNode; className?: string }) {
  return (
    <div className={cx("grid gap-4 lg:grid-cols-3", className)}>
      {PLANS.map((p) => {
        const state = current === p.id ? "current" : current && PLAN_RANK[current] > PLAN_RANK[p.id] ? "downgrade" : "upgrade";
        return (
          <section
            key={p.id}
            className={cx(
              "vt-ink relative flex flex-col rounded-2xl bg-[#141C29] p-6",
              p.recommended && "!border-[#F2C06B]/70 shadow-[0_0_0_1px_rgba(242,192,107,0.25),0_30px_60px_-30px_rgba(242,192,107,0.35)]",
            )}
          >
            {p.recommended && (
              <span className="absolute -top-3 right-5 rounded-full bg-[#F2C06B] px-3 py-1 text-[11px] font-bold text-[#10151D]">Recommended</span>
            )}
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-xl font-semibold tracking-tight">{p.name}</h3>
              {state === "current" && <span className="rounded-full border border-[#72C6BD]/50 bg-[#72C6BD]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#72C6BD]">Current plan</span>}
            </div>
            <p className="mt-3 flex items-baseline gap-1">
              <span className="text-4xl font-semibold tracking-tight">{p.price}</span>
              <span className="text-sm text-[#F4F1E9]/55">{p.cadence}</span>
            </p>
            <p className="mt-1 text-sm text-[#F4F1E9]/60">{p.blurb}</p>
            <ul className="mt-5 flex-1 space-y-2.5 text-[13.5px] text-[#F4F1E9]/85">
              {p.features.map((f) => (
                <li key={f} className="flex gap-2">
                  <Check className={p.recommended ? "mt-0.5 text-[#F2C06B]" : "mt-0.5 text-[#72C6BD]"} />
                  {f}
                </li>
              ))}
            </ul>
            <div className="mt-6">{action(p, state)}</div>
          </section>
        );
      })}
    </div>
  );
}
