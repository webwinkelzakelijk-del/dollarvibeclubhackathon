import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getRoomByOwner, listVersionsForOwner } from "@/lib/rooms";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { BuildingDesigner } from "@/features/city/ui/BuildingDesigner";
import "@/components/ui/ui.css";
import "@/features/city/ui/city.css";
import "@/features/city/ui/designer.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Building designer · Vibe Tribe",
  description: "Design your brand's building on the Vibe Tribe city map: style, floors, rooftop, colours, sign and logo.",
};

export default async function BuildingPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/building");
  const room = await getRoomByOwner(user.id);
  const versions = room ? await listVersionsForOwner(user.id) : [];
  const base = versions.find((v) => v.id === room?.approvedVersionId) ?? versions[0];
  return (
    <div className="vt-page">
      <SiteHeader user={user} />
      {base ? (
        <BuildingDesigner
          profile={{ name: base.profile.name, category: base.profile.category, brand: base.profile.brand ?? null, building: base.profile.building ?? null }}
          live={!!room?.approvedVersionId}
          canBuild={!!user.membershipPaidAt && !!user.agentConnectedAt}
        />
      ) : (
        <main className="vtk-d-empty">
          <h1>Your building</h1>
          <p>
            You don&apos;t have a room yet. Create one first — your building is the outside of your room on the city map.{" "}
            <Link href="/dashboard">Go to your dashboard</Link>
          </p>
        </main>
      )}
    </div>
  );
}
