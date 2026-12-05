import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { openSlots } from "@/lib/rooms";
import { TIERS, type PlotTier } from "@/lib/business/plans";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { ButtonLink } from "@/components/ui/Button";
import { PricingPlans } from "@/components/business/PricingPlans";
import { StaticSlotMap } from "@/components/business/StaticSlotMap";
import { loadOccupied } from "@/components/dashboard/data";
import "@/components/ui/ui.css";

export const metadata: Metadata = {
  title: "Pricing · Vibe Tribe",
  description: "Open a storefront in the Vibe Tribe business district. Starter $10 one-time, Pro $29/month, Flagship $199/month.",
};
export const dynamic = "force-dynamic";

const FAQ = [
  ["Is any of this real money?", "No. Vibe Tribe is a hackathon demo: every checkout is simulated and clearly labelled. No card is charged and no payment details are stored."],
  ["What do I get with Starter?", "One room on the world map with your public profile and call-to-action. Your agent builds it through MCP, an API key, or the PDF brief and a transparent PNG upload. A curator places it on a standard plot."],
  ["How do plots and tiers work?", "Plots touching the Tribe Center plaza are Prime, the next ring is Central, everything further out is Standard. Pro and Flagship members pick the plot they want; a curator confirms it when approving the room."],
  ["What analytics do I see?", "Visitors, map views, room entries, profile opens, call-to-action and website clicks, plus where visitors came from (share links, QR codes, embeds). We never store IP addresses or personal data for analytics."],
  ["How do leads reach me?", "Pro and Flagship rooms show a short contact form on the profile. Messages land in your dashboard inbox, where you can mark them contacted or export them as CSV."],
  ["Can I change plans later?", "Yes — upgrade, downgrade or go back to Starter from your dashboard at any time. Your room stays on the map."],
] as const;

export default async function PricingPage() {
  const user = await getCurrentUser();
  const [slots, occupied] = await Promise.all([openSlots(), loadOccupied()]);
  return (
    <div className="vt-page">
      <SiteHeader user={user} />
      <main className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
        <section className="vt-fade-up mx-auto max-w-3xl pb-12 pt-14 text-center sm:pt-20">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F2C06B]">Pricing</p>
          <h1 className="mt-3 text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">A storefront in the district, priced like a website.</h1>
          <p className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-[#F4F1E9]/65">
            Your agent designs the room. Visitors walk in, meet the owner and become customers. Pick the presence that fits your business.
          </p>
          <p className="mt-5 inline-flex items-center gap-2 rounded-full border border-dashed border-[#F2C06B]/50 bg-[#F2C06B]/[0.07] px-3 py-1 text-[12px] font-medium text-[#F2C06B]">
            Demo pricing — all checkouts are simulated, no real money
          </p>
        </section>

        <PricingPlans signedIn={!!user} />

        <section className="mt-20 grid items-center gap-10 lg:grid-cols-[1fr_1.1fr]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F2C06B]">Location, location</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight">Plots closer to the plaza get more visitors.</h2>
            <p className="mt-3 text-[15px] leading-relaxed text-[#F4F1E9]/65">
              Every tour starts at Tribe Center. Pro and Flagship members choose their plot; Flagship rooms take a 2×2 corner lot.
            </p>
            <ul className="mt-6 space-y-3">
              {(Object.keys(TIERS) as PlotTier[]).map((t) => (
                <li key={t} className="vt-ink flex items-center gap-4 rounded-xl bg-[#141C29] px-4 py-3">
                  <span className="h-4 w-4 rotate-45 rounded-[3px] border-2" style={{ borderColor: TIERS[t].color, background: `${TIERS[t].color}33` }} />
                  <div className="flex-1">
                    <p className="font-semibold">{TIERS[t].label}</p>
                    <p className="text-[13px] text-[#F4F1E9]/55">{TIERS[t].note}</p>
                  </div>
                  <p className="font-semibold" style={{ color: TIERS[t].color }}>
                    {TIERS[t].price}
                  </p>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[12px] text-[#F4F1E9]/45">Plot choice is included with Pro and Flagship.</p>
          </div>
          <div className="vt-ink rounded-2xl bg-[#0E1420] p-4 sm:p-6">
            <StaticSlotMap slots={slots} occupied={occupied} />
            <p className="mt-2 text-center text-[12px] text-[#F4F1E9]/45">Live map of open plots right now</p>
          </div>
        </section>

        <section className="mx-auto mt-20 max-w-3xl">
          <h2 className="text-center text-3xl font-semibold tracking-tight">Questions</h2>
          <div className="mt-8 divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-[#141C29]/60">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group px-5 py-4 [&_summary::-webkit-details-marker]:hidden">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {q}
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-white/15 text-[#F4F1E9]/60 transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 text-[14px] leading-relaxed text-[#F4F1E9]/65">{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="vt-ink-strong relative mt-20 overflow-hidden rounded-3xl bg-[#141C29] px-6 py-12 text-center sm:px-12">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_120%,rgba(242,192,107,0.18),transparent_60%)]" aria-hidden />
          <h2 className="relative text-3xl font-semibold tracking-tight">Open your room tonight.</h2>
          <p className="relative mx-auto mt-2 max-w-md text-[15px] text-[#F4F1E9]/65">Sign up, connect your agent and ask it to build your storefront. A curator places it on the map.</p>
          <div className="relative mt-6 flex flex-wrap justify-center gap-3">
            <ButtonLink href={user ? "/dashboard" : "/signup"} size="lg">
              Open your room
            </ButtonLink>
            <ButtonLink href="/" variant="outline" size="lg">
              Explore the map
            </ButtonLink>
          </div>
          <p className="relative mt-4 text-[12px] text-[#F4F1E9]/40">
            Agent setup guide: <Link href="/docs/agents" className="underline hover:text-[#F4F1E9]/70">/docs/agents</Link>
          </p>
        </section>
      </main>
    </div>
  );
}
