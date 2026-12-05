import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { listVersionsForOwner } from "@/lib/rooms";
import { KIT_SAMPLE_NAMES, listKits, suggestKit } from "@/lib/room-kits";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { KitStudio } from "./kit-studio";
import "@/components/ui/ui.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Room kits · Vibe Tribe",
  description: "Pick a ready-made branded pavilion, add your colours and logo, and save a private draft in a minute.",
};

export default async function KitsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/kits");
  const versions = await listVersionsForOwner(user.id);
  const last = versions[0]?.profile ?? null;
  const kits = listKits();
  return (
    <div className="vt-page">
      <SiteHeader user={user} />
      <KitStudio
        kits={kits}
        samples={KIT_SAMPLE_NAMES}
        initialKit={suggestKit(last?.category)}
        initialProfile={last}
        canBuild={!!user.membershipPaidAt && !!user.agentConnectedAt}
        membershipPaid={!!user.membershipPaidAt}
        agentConnected={!!user.agentConnectedAt}
      />
    </div>
  );
}
