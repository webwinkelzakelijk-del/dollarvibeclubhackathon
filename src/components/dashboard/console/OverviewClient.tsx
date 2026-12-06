"use client";
/* eslint-disable @next/next/no-img-element -- room art and thumbnails are served from /api/art */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { CopyField } from "@/components/ui/CopyField";
import { cx } from "@/components/ui/cx";
import { Pill, type PillTone } from "@/components/ui/Pill";
import { Toasts, useToasts } from "@/components/ui/Toast";
import { track } from "@/lib/track";
import { CheckoutModal } from "../CheckoutModal";
import { useOwnerLive } from "./useOwnerLive";
import { TemplatePicker } from "@/features/discover/client/TemplatePicker";

export type OverviewStep = { key: string; title: string; desc: string; done: boolean; href?: string; action?: "pay"; cta: string };
export type GrowCard = { key: string; title: string; desc: string; href: string; cta: string; done?: boolean };
export type OverviewDTO = {
  name: string;
  paid: boolean;
  connected: boolean;
  room: {
    id: string;
    slug: string;
    name: string;
    tagline: string;
    thumb: string;
    brand: string;
    live: boolean;
    status: { label: string; tone: PillTone; note: string };
    plot: { x: number; y: number; tier: string } | null;
  } | null;
  kpis: { visitors: number; profileOpens: number; ctaClicks: number; newLeads: number; upcomingLaunches: number | null } | null;
  steps: OverviewStep[];
  grow: GrowCard[];
  shareUrl: string | null;
  /** C-9: share kit once the room is live */
  shareKit?: { qr: string; embed: string; poster: string } | null;
  plan: string | null;
  /** F-3 #15: one-click industry templates for the walk-in space (only when R-2's editor is in this build) */
  templates?: { category: string; style: string | null } | null;
};

function Kpi({ label, value, href }: { label: string; value: ReactNode; href?: string }) {
  const body = (
    <>
      <p className="text-[12.5px] text-[#F4F1E9]/60">{label}</p>
      <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight">{value}</p>
    </>
  );
  return href ? (
    <Link href={href} className="vt-ink block rounded-[3px] bg-[#171D26] p-4 transition-colors hover:border-white/20 sm:p-5">
      {body}
    </Link>
  ) : (
    <div className="vt-ink rounded-[3px] bg-[#171D26] p-4 sm:p-5">{body}</div>
  );
}

export function OverviewClient({ data }: { data: OverviewDTO }) {
  const router = useRouter();
  const [checkout, setCheckout] = useState(false);
  const { toasts, push } = useToasts();
  useOwnerLive({
    roomId: data.room?.id ?? null,
    waitingForAgent: data.paid && !data.connected,
    onConnected: () => push(<span className="font-semibold text-[#72C6BD]">Agent connected ✓</span>),
  });
  const done = data.steps.filter((s) => s.done).length;
  const next = data.steps.find((s) => !s.done);
  const r = data.room;

  return (
    <main className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-8 sm:pt-10">
      <header className="vt-fade-up mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="hp-label text-[#9FD8D1]">Overview</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{r ? `Your room in Vibe Tribe` : `Welcome, ${data.name}`}</h1>
          <p className="mt-1 text-sm text-[#F4F1E9]/60">{next ? `Next: ${next.title.toLowerCase()}.` : "Everything is set up. Keep growing your storefront."}</p>
        </div>
        <div className="w-full sm:w-60">
          <div className="flex justify-between text-[12px] text-[#F4F1E9]/60">
            <span>Setup</span>
            <span className="font-semibold text-[#F4F1E9]">
              {done} / {data.steps.length}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
            <div className="h-full rounded-full bg-gradient-to-r from-[#9FD8D1] to-[#72C6BD] transition-[width] duration-700" style={{ width: `${(done / data.steps.length) * 100}%` }} />
          </div>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        {/* Room panel */}
        <section className="vt-ink relative flex flex-col overflow-hidden rounded-[3px] bg-[#121A27]">
          <div
            className="pointer-events-none absolute inset-0"
            style={{ background: `radial-gradient(ellipse 70% 55% at 50% 45%, ${r?.brand ?? "#9FD8D1"}2e, transparent 70%)` }}
            aria-hidden
          />
          <div className={cx("relative flex flex-1 items-center justify-center p-6", r ? "min-h-[300px]" : "min-h-[200px] lg:min-h-[340px]")}>
            {r ? (
              <img src={r.thumb} alt={`${r.name} room`} className="vt-fade-up aspect-square w-full max-w-[300px] object-contain drop-shadow-[0_30px_40px_rgba(0,0,0,0.55)]" />
            ) : (
              <div className="text-center">
                <svg viewBox="0 0 120 80" className="mx-auto h-24 w-36" aria-hidden>
                  <path d="M60 12 108 36 60 60 12 36Z" fill="none" stroke="#F4F1E9" strokeOpacity="0.35" strokeWidth="1.5" strokeDasharray="5 5" />
                  <path d="M60 26v20M50 36h20" stroke="#9FD8D1" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <p className="mt-2 font-semibold">No room yet</p>
                <p className="mx-auto mt-1 max-w-[240px] text-[13px] text-[#F4F1E9]/55">Your agent designs it; a curator places it on the map.</p>
              </div>
            )}
          </div>
          {r && (
            <div className="relative border-t border-white/[0.07] bg-[#0E1520]/80 p-4 backdrop-blur sm:p-5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold tracking-tight">{r.name}</h2>
                <Pill tone={r.status.tone} dot>
                  {r.status.label}
                </Pill>
              </div>
              <p className="mt-0.5 line-clamp-1 text-[13px] text-[#F4F1E9]/55">{r.tagline}</p>
              <p className="mt-1 text-[12.5px] text-[#F4F1E9]/50">
                {r.status.note}
                {r.plot && ` · plot (${r.plot.x}, ${r.plot.y}) · ${r.plot.tier}`}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {r.live && (
                  <ButtonLink href={`/p/${r.slug}`} size="sm" variant="teal">
                    Open room page
                  </ButtonLink>
                )}
                <ButtonLink href="/dashboard/room" size="sm" variant="outline">
                  Manage versions
                </ButtonLink>
                {r.live && (
                  <ButtonLink href="/" size="sm" variant="ghost">
                    See it on the map
                  </ButtonLink>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Numbers + steps */}
        <div className="flex min-w-0 flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            {data.kpis ? (
              <>
                <Kpi label="Visitors this week" value={data.kpis.visitors.toLocaleString()} href="/dashboard/analytics" />
                <Kpi label="Profile opens" value={data.kpis.profileOpens.toLocaleString()} href="/dashboard/analytics" />
                <Kpi label="CTA clicks" value={data.kpis.ctaClicks.toLocaleString()} href="/dashboard/analytics" />
                <Kpi label="New leads" value={data.kpis.newLeads} href="/dashboard/leads" />
              </>
            ) : (
              <div className="col-span-2 rounded-[3px] border border-dashed border-white/12 px-5 py-6 text-center text-[13px] text-[#F4F1E9]/55">
                Visitor numbers appear here once your room is live on the map.
                <Link href="/dashboard/analytics" className="mt-1 block font-semibold text-[#9FD8D1] hover:underline">
                  Preview analytics with demo data →
                </Link>
              </div>
            )}
          </div>

          <section className="vt-ink rounded-[3px] bg-[#171D26] p-2 sm:p-3">
            <p className="px-3 pb-1 pt-2 hp-label text-[#F4F1E9]/45">Getting set up</p>
            <ol>
              {data.steps.map((s) => {
                const isNext = next?.key === s.key;
                return (
                  <li key={s.key} className={cx("flex items-center gap-3 rounded-[3px] px-3 py-2.5", isNext && "bg-[#9FD8D1]/[0.06]")}>
                    <span
                      className={cx(
                        "grid h-7 w-7 shrink-0 place-items-center rounded-full border text-[11px] font-bold",
                        s.done ? "border-[#72C6BD]/60 bg-[#72C6BD]/15 text-[#72C6BD]" : isNext ? "border-[#9FD8D1] text-[#9FD8D1]" : "border-white/15 text-[#F4F1E9]/35",
                      )}
                      aria-hidden
                    >
                      {s.done ? (
                        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5">
                          <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      ) : (
                        data.steps.indexOf(s) + 1
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={cx("text-[14px]", s.done ? "text-[#F4F1E9]/55 line-through decoration-white/20" : "font-medium")}>{s.title}</p>
                      {!s.done && <p className="text-[12.5px] text-[#F4F1E9]/50">{s.desc}</p>}
                    </div>
                    {!s.done &&
                      (s.action === "pay" ? (
                        <Button size="sm" variant={isNext ? "primary" : "outline"} onClick={() => setCheckout(true)}>
                          {s.cta}
                        </Button>
                      ) : s.href ? (
                        <ButtonLink href={s.href} size="sm" variant={isNext ? "primary" : "outline"}>
                          {s.cta}
                        </ButtonLink>
                      ) : null)}
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </div>

      {data.templates && <TemplatePicker category={data.templates.category} style={data.templates.style} />}

      {data.shareUrl && r && (
        <section className="vt-ink mt-4 rounded-[3px] bg-[#171D26] p-4 sm:p-5" aria-labelledby="share-kit-title" data-testid="share-kit">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="share-kit-title" className="font-semibold">
              <span className="text-[#72C6BD]">You&apos;re live.</span> Bring your first visitors
            </h2>
            <p className="text-[13px] text-[#F4F1E9]/55">Visits from these links show up as “share” and “qr” in your analytics.</p>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
            <div className="flex min-w-0 flex-col gap-3">
              <div>
                <p className="mb-1 hp-label text-[#F4F1E9]/45">Your link</p>
                <CopyField value={data.shareUrl} onCopy={() => track("share", r.slug)} />
              </div>
              {data.shareKit && (
                <div>
                  <p className="mb-1 hp-label text-[#F4F1E9]/45">Embed on your website</p>
                  <CopyField value={data.shareKit.embed} />
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <ButtonLink href={`/p/${r.slug}`} size="sm" variant="teal">
                  See it on the map
                </ButtonLink>
                {data.shareKit && (
                  <ButtonLink href={data.shareKit.poster} size="sm" variant="outline">
                    Print a poster
                  </ButtonLink>
                )}
                <ButtonLink href="/dashboard/launches" size="sm" variant="ghost">
                  Schedule a launch night
                </ButtonLink>
              </div>
            </div>
            {data.shareKit && (
              <figure className="flex flex-col items-center gap-1 justify-self-start md:justify-self-end">
                <img src={data.shareKit.qr} alt={`QR code that opens ${r.name} on Vibe Tribe`} width={132} height={132} className="h-[132px] w-[132px]" />
                <figcaption className="text-[12px] text-[#F4F1E9]/50">Scan to visit</figcaption>
              </figure>
            )}
          </div>
        </section>
      )}

      {data.grow.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 hp-label text-[#F4F1E9]/45">Grow your business</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {data.grow.map((g) => (
              <Link key={g.key} href={g.href} className="vt-ink group flex flex-col rounded-[3px] bg-[#171D26] p-4 transition-colors hover:border-white/20">
                <p className="font-semibold">{g.title}</p>
                <p className="mt-1 flex-1 text-[13px] text-[#F4F1E9]/55">{g.desc}</p>
                <p className={cx("mt-3 text-[13px] font-semibold", g.done ? "text-[#72C6BD]" : "text-[#9FD8D1]")}>{g.done ? "✓ " : ""}{g.cta} →</p>
              </Link>
            ))}
          </div>
        </section>
      )}

      <CheckoutModal open={checkout} onClose={() => setCheckout(false)} name={data.name} onPaid={() => router.refresh()} />
      <Toasts toasts={toasts} />
    </main>
  );
}
