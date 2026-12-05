import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getRoomByOwner } from "@/lib/rooms";
import { getRoomPoll } from "@/features/community/server/polls";
import { PollManager } from "@/features/community/ui/PollManager";
import "@/features/community/core.css";
import "@/features/community/ui/base.css";
import "@/features/community/ui/community.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Visitor poll · Vibe Tribe" };

export default async function PollDashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/poll");
  const room = await getRoomByOwner(user.id);
  const data = room ? await getRoomPoll(room.id, null) : null;
  return (
    <main className="vtc-root" style={{ minHeight: "100dvh", padding: "32px 16px 64px", background: "radial-gradient(ellipse 70% 40% at 80% 0%, rgba(114,198,189,.08), transparent 70%), #020814" }}>
      <div style={{ maxWidth: 720, margin: "0 auto", display: "grid", gap: 20 }}>
        <nav className="vtc-row" style={{ fontSize: 13 }}>
          <Link className="vtc-link" href="/dashboard">
            ← Dashboard
          </Link>
          <span className="vtc-muted">·</span>
          <Link className="vtc-link" href="/">
            World map
          </Link>
        </nav>
        <header>
          <h1 className="vtc-h" style={{ fontSize: 32 }}>
            Ask your visitors
          </h1>
          <p className="vtc-muted" style={{ margin: "6px 0 0" }}>
            A poll with 2–5 options appears in your room profile&apos;s <b>Poll</b> tab. Visitors get one vote each and see results animate live. Your agent can do this too with the MCP tool{" "}
            <code>create_poll</code>.
          </p>
        </header>
        {!room ? (
          <div className="vtc-panel" style={{ padding: 20 }}>
            You don&apos;t have a room yet. Build one from your{" "}
            <Link className="vtc-link" href="/dashboard">
              dashboard
            </Link>{" "}
            first — then come back to ask your visitors a question.
          </div>
        ) : (
          <PollManager slug={room.slug} live={room.gridX !== null} initial={data} />
        )}
      </div>
    </main>
  );
}
