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
      {PLANS.map((p, i) => {
        const state = current === p.id ? "current" : current && PLAN_RANK[current] > PLAN_RANK[p.id] ? "downgrade" : "upgrade";
        // flagship = premium (gold accent); the recommended plan glows blue
        const premium = p.id === "flagship";
        return (
          <section
            key={p.id}
            data-reveal=""
            className={cx("vt-ink relative flex flex-col p-6 pt-5", p.recommended && "hp-glow", premium && "hp-gold hp-keep-gold")}
          >
            <div className="flex items-center justify-between gap-3">
              <span className="hp-tag">{String(i + 1).padStart(3, "0")}</span>
              <span className="flex gap-1.5">
                {p.recommended && (
                  <span className="hp-mono inline-flex items-center gap-1.5 border border-[#5FB6FF]/60 bg-[#2F8BFF]/15 px-2 py-[3px] text-[10px] uppercase tracking-[0.12em] text-[#8CCBFF]">
                    <span className="hp-sq !h-[5px] !w-[5px]" aria-hidden />
                    Recommended
                  </span>
                )}
                {state === "current" && (
                  <span className="hp-mono inline-flex items-center gap-1.5 border border-[#72C6BD]/50 bg-[#72C6BD]/10 px-2 py-[3px] text-[10px] uppercase tracking-[0.12em] text-[#72C6BD]">
                    <span className="hp-sq !h-[5px] !w-[5px]" aria-hidden />
                    Current plan
                  </span>
                )}
              </span>
            </div>
            <h3 className="mt-3 text-[13px] font-semibold uppercase tracking-[0.16em] text-[#DCE6FF]/85">{p.name}</h3>
            <p className="mt-2 flex items-baseline gap-1.5">
              <span className={cx("text-5xl font-bold tracking-tight", premium ? "text-[#F2C06B]" : "hp-glow-text")}>{p.price}</span>
              <span className="hp-mono text-[11px] uppercase tracking-[0.12em] text-[#6E7FA6]">{p.cadence}</span>
            </p>
            <p className="mt-1 text-sm text-[#DCE6FF]/60">{p.blurb}</p>
            <div className="hp-rule mt-5" aria-hidden />
            <ul className="mt-5 flex-1 space-y-2.5 text-[13.5px] text-[#DCE6FF]/85">
              {p.features.map((f) => (
                <li key={f} className="flex items-start gap-2.5">
                  <span className={cx("hp-sq mt-[6px]", premium ? "text-[#F2C06B]" : p.recommended ? "text-[#5FB6FF]" : "text-[#72C6BD]")} aria-hidden />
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
