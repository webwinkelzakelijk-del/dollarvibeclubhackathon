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
import "@/components/ui/ui.css";
import { PageHead } from "@/components/dashboard/console/PageHead";
import { buttonClass } from "@/components/ui/button-class";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Visitor poll · Vibe Tribe" };

export default async function PollDashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/poll");
  const room = await getRoomByOwner(user.id);
  const data = room ? await getRoomPoll(room.id, null) : null;
  return (
    <div className="vtc-root hp-vtc mx-auto max-w-3xl px-4 pb-24 pt-8 text-[#F4F1E9] sm:px-6 sm:pt-10">
      <PageHead
        eyebrow="Polls"
        title="Ask your visitors"
        sub={
          <>
            A poll with 2–5 options appears in your room profile&apos;s <b>Poll</b> tab. Visitors get one vote each and see results animate live. Your agent can do
            this too with the MCP tool <code className="hp-mono text-[#72C6BD]">create_poll</code>.
          </>
        }
      />
      {!room ? (
        <div className="vt-ink flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <p className="hp-label flex items-center gap-2 text-[#9FD8D1]">
            <span className="hp-sq" aria-hidden />
            No room on your account yet
          </p>
          <Link href="/dashboard/build" className={buttonClass("primary", "md")}>
            Build my room
          </Link>
        </div>
      ) : (
        <PollManager slug={room.slug} live={room.gridX !== null} initial={data} />
      )}
    </div>
  );
}
