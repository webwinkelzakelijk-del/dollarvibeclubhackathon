import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { PageHead } from "@/components/dashboard/console/PageHead";
import { LiveBuild } from "@/features/agents/ui/LiveBuild";
import { ShareControls } from "@/features/agents/ui/ShareControls";
import { liveState } from "@/features/agents/server/live";
import "@/features/agents/ui/agents.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Live build · Vibe Tribe", robots: { index: false } };

export default async function LiveBuildPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/agent-live");
  const state = await liveState(user, (v) => `/api/art/${v}`);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-20 pt-6 sm:px-8 sm:pt-10">
      <PageHead
        eyebrow="Build with your agent · live"
        title="Watch your agent build"
        sub={
          <>
            Every MCP or API call your agent makes (room created, kit chosen, sign, colours, props, art, links, files) appears here the moment it happens.
            Connect Claude Code, Codex or Gemini CLI to <code className="ag-mono text-[#72C6BD]">{origin}/api/mcp</code> and ask it to build your room.
          </>
        }
        right={<ShareControls initialExpires={state.share?.expiresAt ?? null} />}
      />
      <LiveBuild worldHref={state.room?.live ? `/p/${state.room.slug}` : "/?live=1"} />
    </main>
  );
}
