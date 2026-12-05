import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getPlanState } from "@/lib/business/server";
import { planById } from "@/lib/business/plans";
import { loadApiKeys } from "@/components/dashboard/data";
import { PageHead } from "@/components/dashboard/console/PageHead";
import { hasRoute } from "@/components/dashboard/console/routes";
import { SignOutButton } from "@/components/ui/SignOutButton";

export const metadata: Metadata = { title: "Settings · Vibe Tribe" };
export const dynamic = "force-dynamic";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-[13px] text-[#F4F1E9]/55">{label}</span>
      <span className="text-[14px] text-[#F4F1E9]">{children}</span>
    </div>
  );
}

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/settings");
  const [plan, keys] = await Promise.all([getPlanState(user.id), loadApiKeys(user)]);
  const p = planById(plan.plan);
  return (
    <main className="mx-auto max-w-3xl px-4 pb-24 pt-6 sm:px-8 sm:pt-10">
      <PageHead eyebrow="Settings" title="Account" sub="Your account, plan and agent access." />

      <section className="vt-ink divide-y divide-white/[0.06] rounded-2xl bg-[#141C29]">
        <Row label="Name">{user.displayName}</Row>
        <Row label="Username">
          <span className="font-mono">@{user.username}</span>
        </Row>
        <Row label="Email">{user.email}</Row>
        <Row label="Role">{user.role === "admin" ? "Member + curator (admin)" : "Member"}</Row>
        <Row label="Member since">{user.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</Row>
      </section>

      <h2 className="mb-2 mt-8 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F4F1E9]/45">Plan &amp; agent access</h2>
      <section className="vt-ink divide-y divide-white/[0.06] rounded-2xl bg-[#141C29]">
        <Row label="Plan">
          <Link href="/dashboard/plan" className="font-semibold text-[#F2C06B] hover:underline">
            {p ? `${p.name} · ${p.price}${p.cadence}` : "No plan yet"} →
          </Link>
        </Row>
        <Row label="Listing fee">{user.membershipPaidAt ? "Paid (simulated)" : "Not paid"}</Row>
        <Row label="Agent connection">{user.agentConnectedAt ? <span className="text-[#72C6BD]">Connected ✓</span> : "Not connected yet"}</Row>
        <Row label="API keys">
          <Link href="/dashboard/build#api" className="text-[#F2C06B] hover:underline">
            {keys.length} active · manage →
          </Link>
        </Row>
        {plan.subscription?.customDomain && <Row label="Custom domain">{plan.subscription.customDomain}</Row>}
      </section>

      <h2 className="mb-2 mt-8 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F4F1E9]/45">More</h2>
      <section className="vt-ink divide-y divide-white/[0.06] rounded-2xl bg-[#141C29]">
        {hasRoute("me/donations") && (
          <Row label="Tips you sent and received">
            <Link href="/me/donations" className="text-[#F2C06B] hover:underline">
              My support →
            </Link>
          </Row>
        )}
        {user.role === "admin" && (
          <Row label="Curator tools">
            <Link href="/admin" className="text-[#F2C06B] hover:underline">
              Approval queue →
            </Link>
          </Row>
        )}
        <Row label="Agent setup guide">
          <Link href="/docs/agents" className="text-[#F2C06B] hover:underline">
            /docs/agents →
          </Link>
        </Row>
        <div className="flex items-center justify-between px-5 py-3.5">
          <span className="text-[13px] text-[#F4F1E9]/55">Session</span>
          <SignOutButton className="!px-3 text-[#F08A7E] hover:!text-[#F08A7E]" />
        </div>
      </section>
    </main>
  );
}
