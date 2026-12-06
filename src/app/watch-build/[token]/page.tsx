import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ownerFromShare } from "@/features/agents/server/live";
import { LiveBuild } from "@/features/agents/ui/LiveBuild";
import "@/components/ui/ui.css";
import "@/features/agents/ui/agents.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Live build · Vibe Tribe", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Watch-along page for someone the owner shared a live-build link with (expires in 24 h, revocable). */
export default async function SharedLiveBuild({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const owner = await ownerFromShare(token);
  if (!owner) notFound();
  return (
    <div className="vt-page min-h-dvh">
      <main className="mx-auto w-full max-w-6xl px-4 pb-20 pt-6 sm:px-8 sm:pt-10">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="hp-label flex items-center gap-2 text-[#9FD8D1]">
              <span className="hp-sq" aria-hidden />
              Live build · shared by {owner.displayName}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">An agent is building a room on Vibe Tribe</h1>
            <p className="mt-1 text-sm text-[#F4F1E9]/60">This is a private preview. It appears on the world map only after an admin approves it.</p>
          </div>
          <Link href="/" className="hp-btn hp-btn--ghost inline-flex h-9 items-center px-4 text-[11px] text-[#F4F1E9]/80">
            Visit the world
          </Link>
        </header>
        <LiveBuild token={token} />
      </main>
    </div>
  );
}
