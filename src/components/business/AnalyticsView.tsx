"use client";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { CopyField } from "@/components/ui/CopyField";
import { cx } from "@/components/ui/cx";
import type { AnalyticsDTO } from "@/lib/business/server";
import { LineChart } from "./LineChart";
import { track } from "@/lib/track";

export type RoomOption = { slug: string; name: string; demo: boolean; mine: boolean };

const ICONS: Record<string, ReactNode> = {
  visitors: <path d="M7 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 0a2.5 2.5 0 1 0 0-5M2.5 19c.6-3 2.4-4.5 4.5-4.5s3.9 1.5 4.5 4.5M14 14.6c2 .1 3.6 1.5 4 4.4" />,
  opens: <path d="M2.5 11S6 5 11 5s8.5 6 8.5 6-3.5 6-8.5 6-8.5-6-8.5-6Zm8.5 2.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />,
  cta: <path d="M6 3.5 16.5 12l-4.7.9 2.7 5-2 1-2.7-5L6 17Z" />,
  leads: <path d="M3 6h16v11H3Zm0 0 8 6 8-6" />,
  rsvps: <path d="M4 6h14v13H4Zm0 4h14M8 3.5v4M14 3.5v4M8 14h2" />,
};

function Delta({ now, prev }: { now: number; prev: number }) {
  if (!prev && !now) return <span className="text-[#F4F1E9]/40">—</span>;
  if (!prev) return <span className="text-[#72C6BD]">new</span>;
  const pct = Math.round(((now - prev) / prev) * 100);
  return (
    <span className={pct >= 0 ? "text-[#72C6BD]" : "text-[#F08A7E]"}>
      {pct >= 0 ? "↑" : "↓"} {Math.abs(pct)}% <span className="text-[#F4F1E9]/40">vs last week</span>
    </span>
  );
}

function Kpi({ icon, label, value, children, className }: { icon: string; label: string; value: number | string; children?: ReactNode; className?: string }) {
  return (
    <div className={cx("vt-ink rounded-2xl bg-[#141C29] p-4 sm:p-5", className)}>
      <div className="flex items-center gap-2 text-[13px] text-[#F4F1E9]/70">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#72C6BD]/10 text-[#72C6BD]">
          <svg viewBox="0 0 22 22" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            {ICONS[icon]}
          </svg>
        </span>
        {label}
      </div>
      <p className="mt-3 text-3xl font-semibold tracking-tight tabular-nums">{typeof value === "number" ? value.toLocaleString() : value}</p>
      <p className="mt-1 text-[12px]">{children}</p>
    </div>
  );
}

const FUNNEL_LABEL: Record<string, string> = {
  map_view: "Seen on the map",
  enter: "Entered the room",
  profile_open: "Opened the profile",
  cta_click: "Clicked your CTA",
  website_click: "Visited your website",
  share: "Shared your room",
};

export function AnalyticsView({ initial, rooms, locked, origin }: { initial: AnalyticsDTO; rooms: RoomOption[]; locked: boolean; origin: string }) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function load(days: 7 | 30, slug = data.room.slug) {
    setBusy(true);
    try {
      const res = await fetch(`/api/business/analytics?days=${days}&room=${encodeURIComponent(slug)}`, { cache: "no-store" });
      if (res.ok) {
        setData(await res.json());
        router.replace(`/dashboard/analytics?room=${encodeURIComponent(slug)}&days=${days}`, { scroll: false });
      }
    } finally {
      setBusy(false);
    }
  }

  const t = data.totals;
  const fmax = Math.max(1, ...data.funnel.map((f) => f.count));
  const rmax = Math.max(1, ...data.referrers.map((r) => r.count));
  const gated = locked && !data.demo;

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-6 sm:pt-10">
      <header className="vt-fade-up mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F2C06B]">Analytics</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{data.room.name}</h1>
          <p className="mt-1 text-sm text-[#F4F1E9]/60">How visitors find and use your storefront. No personal data is collected.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {rooms.length > 1 && (
            <select
              aria-label="Room"
              value={data.room.slug}
              onChange={(e) => load(data.days as 7 | 30, e.target.value)}
              className="h-10 max-w-[220px] rounded-xl border border-white/10 bg-[#141C29] px-3 text-sm focus:border-[#72C6BD] focus:outline-none"
            >
              {rooms.map((r) => (
                <option key={r.slug} value={r.slug}>
                  {r.name}
                  {r.mine ? " (yours)" : r.demo ? " — demo" : ""}
                </option>
              ))}
            </select>
          )}
          <div className="flex rounded-xl border border-white/10 bg-[#141C29] p-1" role="tablist" aria-label="Range">
            {([7, 30] as const).map((d) => (
              <button
                key={d}
                role="tab"
                aria-selected={data.days === d}
                onClick={() => load(d)}
                className={cx("rounded-lg px-3 py-1.5 text-xs font-semibold", data.days === d ? "bg-white/10 text-[#F4F1E9]" : "text-[#F4F1E9]/55 hover:text-[#F4F1E9]")}
              >
                {d} days
              </button>
            ))}
          </div>
        </div>
      </header>

      {data.demo && (
        <div className="mb-6 flex flex-col gap-2 rounded-xl border border-dashed border-[#F2C06B]/55 bg-[#F2C06B]/[0.07] px-4 py-3 text-[13px] text-[#F2C06B] sm:flex-row sm:items-center sm:justify-between">
          <span>
            <b>Demo data.</b> Sample numbers for a showcase storefront — never mixed into real members&apos; analytics.
          </span>
          {rooms.every((r) => !r.mine) && (
            <ButtonLink href="/dashboard" variant="outline" size="sm">
              Build your own room
            </ButtonLink>
          )}
        </div>
      )}

      <div className={cx("grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5", busy && "opacity-60 transition-opacity")}>
        <Kpi icon="visitors" label="Visitors this week" value={t.visitors}>
          <Delta now={t.visitors} prev={t.visitorsPrev} />
        </Kpi>
        <Kpi icon="opens" label="Profile opens" value={t.profileOpens}>
          <Delta now={t.profileOpens} prev={t.profileOpensPrev} />
        </Kpi>
        <Kpi icon="cta" label="CTA clicks" value={t.ctaClicks}>
          <Delta now={t.ctaClicks} prev={t.ctaClicksPrev} />
        </Kpi>
        <Kpi icon="leads" label="Leads" value={t.leads}>
          <Delta now={t.leads} prev={t.leadsPrev} />
        </Kpi>
        <Kpi icon="rsvps" label="Launch RSVPs" value={t.rsvps ?? "—"} className="col-span-2 lg:col-span-1">
          <span className="text-[#F4F1E9]/40">all launches</span>
        </Kpi>
      </div>

      <div className="relative mt-4">
        <div className={cx("grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]", gated && "pointer-events-none select-none blur-[3px]")} aria-hidden={gated || undefined}>
          <section className="vt-ink min-w-0 rounded-2xl bg-[#141C29] p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Daily activity</h2>
              <span className="text-[12px] text-[#F4F1E9]/45">last {data.days} days</span>
            </div>
            <LineChart data={data.series} />
          </section>
          <div className="flex min-w-0 flex-col gap-4">
            <section className="vt-ink rounded-2xl bg-[#141C29] p-4 sm:p-5">
              <h2 className="mb-3 font-semibold">Visitor journey</h2>
              <ul className="space-y-2.5">
                {data.funnel.map((f, i) => (
                  <li key={f.kind}>
                    <div className="flex justify-between text-[12.5px]">
                      <span className="text-[#F4F1E9]/75">{FUNNEL_LABEL[f.kind]}</span>
                      <span className="tabular-nums text-[#F4F1E9]">
                        {f.count.toLocaleString()}
                        {i > 0 && data.funnel[0].count > 0 && <span className="ml-1.5 text-[#F4F1E9]/40">{Math.round((f.count / data.funnel[0].count) * 100)}%</span>}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                      <div className="h-full rounded-full bg-gradient-to-r from-[#72C6BD] to-[#F2C06B] transition-[width] duration-700" style={{ width: `${(f.count / fmax) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
            <section className="vt-ink rounded-2xl bg-[#141C29] p-4 sm:p-5">
              <h2 className="mb-3 font-semibold">Top referrers</h2>
              {data.referrers.length ? (
                <ul className="space-y-2">
                  {data.referrers.map((r) => (
                    <li key={r.ref} className="flex items-center gap-3 text-[13px]">
                      <span className="w-20 shrink-0 truncate font-mono text-[#F4F1E9]/80">{r.ref}</span>
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                        <span className="block h-full rounded-full bg-[#A9B7FF]" style={{ width: `${(r.count / rmax) * 100}%` }} />
                      </span>
                      <span className="w-10 text-right tabular-nums">{r.count}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[13px] text-[#F4F1E9]/50">No tagged visits yet. Add <code className="font-mono">?ref=</code> to links you share.</p>
              )}
              <CopyField
                className="mt-4 max-w-full overflow-hidden"
                label="Tag a link (e.g. your newsletter)"
                value={`${origin}/p/${data.room.slug}?ref=newsletter`}
                onCopy={() => !data.demo && track("share", data.room.slug)}
              />
            </section>
          </div>
        </div>
        {gated && (
          <div className="absolute inset-0 grid place-items-center p-4">
            <div className="vt-ink-strong max-w-sm rounded-2xl bg-[#141C29] p-6 text-center">
              <p className="text-lg font-semibold">Full analytics are part of Pro</p>
              <p className="mt-1 text-sm text-[#F4F1E9]/60">See daily trends, the visitor journey and where your visitors come from.</p>
              <ButtonLink href="/dashboard/plan?plan=pro" className="mt-4">
                Upgrade to Pro
              </ButtonLink>
            </div>
          </div>
        )}
      </div>
      {busy && <Button variant="ghost" size="sm" className="mt-3" disabled loading>Updating</Button>}
    </div>
  );
}
