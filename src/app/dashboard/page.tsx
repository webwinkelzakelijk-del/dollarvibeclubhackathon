import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { DashboardTabs } from "@/components/business/DashboardTabs";
import { getPlanState } from "@/lib/business/server";
import { requestOrigin } from "@/components/ui/origin";
import { DashboardClient } from "@/components/dashboard/DashboardClient";
import { loadApiKeys, loadDrafts } from "@/components/dashboard/data";
import "@/components/ui/ui.css";

export const metadata: Metadata = { title: "Dashboard · Vibe Tribe" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard");
  const [drafts, keys, origin, plan] = await Promise.all([loadDrafts(user), loadApiKeys(user), requestOrigin(), getPlanState(user.id)]);
  return (
    <div className="vt-page">
      <SiteHeader user={user} />
      <DashboardTabs plan={plan.plan} />
      <DashboardClient
        origin={origin}
        initialDrafts={drafts}
        initialKeys={keys}
        initialMe={{
          id: user.id,
          username: user.username,
          displayName: user.displayName,
          role: user.role,
          membershipPaid: !!user.membershipPaidAt,
          agentConnected: !!user.agentConnectedAt,
        }}
      />
    </div>
  );
}
