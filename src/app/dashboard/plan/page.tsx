import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { PlanPage } from "@/components/business/PlanPage";
import { getPlanState, loadPlotData } from "@/components/business/page-data";

export const metadata: Metadata = { title: "Plan · Vibe Tribe" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/plan");
  const sp = await searchParams;
  const pre = typeof sp.plan === "string" && ["starter", "pro", "flagship"].includes(sp.plan) ? (sp.plan as "starter" | "pro" | "flagship") : null;
  const [plan, plot] = await Promise.all([getPlanState(user.id), loadPlotData(user)]);
  return (
    <>
      <PlanPage initialPlan={plan} initialPlot={plot} preselect={pre} name={user.displayName} />
    </>
  );
}
