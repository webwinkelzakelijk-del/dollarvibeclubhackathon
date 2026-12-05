import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getRoomByOwner } from "@/lib/rooms";
import { loadApiKeys } from "@/components/dashboard/data";
import { requestOrigin } from "@/components/ui/origin";
import { PageHead } from "@/components/dashboard/console/PageHead";
import { BuildClient } from "@/components/dashboard/console/BuildClient";

export const metadata: Metadata = { title: "Build · Vibe Tribe" };
export const dynamic = "force-dynamic";

export default async function BuildPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/build");
  const [keys, origin, room] = await Promise.all([loadApiKeys(user), requestOrigin(), getRoomByOwner(user.id)]);
  return (
    <main className="mx-auto max-w-5xl px-4 pb-24 pt-6 sm:px-8 sm:pt-10">
      <PageHead eyebrow="Build" title="Let your agent build the room" sub="Connect over MCP or an API key, or use the PDF brief and a transparent PNG." />
      <BuildClient
        origin={origin}
        initialKeys={keys}
        paid={!!user.membershipPaidAt}
        connected={!!user.agentConnectedAt}
        roomId={room?.id ?? null}
        name={user.displayName}
      />
    </main>
  );
}
