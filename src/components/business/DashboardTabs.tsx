"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui/cx";

const TABS = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/plan", label: "Plan" },
  { href: "/dashboard/analytics", label: "Analytics" },
  { href: "/dashboard/leads", label: "Leads" },
  { href: "/dashboard/launches", label: "Launches" },
];

/** Sub-navigation for the member area. */
export function DashboardTabs({ plan }: { plan?: string | null }) {
  const path = usePathname();
  return (
    <div className="border-b border-white/[0.06] bg-[#10151D]/60 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto px-4 [scrollbar-width:none] sm:px-6">
        {TABS.map((t) => {
          const active = t.href === "/dashboard" ? path === "/dashboard" : path.startsWith(t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "relative shrink-0 px-3 py-3 text-sm transition-colors",
                active ? "font-semibold text-[#F4F1E9]" : "text-[#F4F1E9]/55 hover:text-[#F4F1E9]",
              )}
            >
              {t.label}
              {active && <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-[#F2C06B]" />}
            </Link>
          );
        })}
        {plan && (
          <Link href="/dashboard/plan" className="ml-auto shrink-0 rounded-full border border-white/10 px-2.5 py-1 text-[11px] font-semibold capitalize text-[#F4F1E9]/70 hover:border-white/25">
            {plan} plan
          </Link>
        )}
      </div>
    </div>
  );
}
