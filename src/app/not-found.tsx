import type { Metadata } from "next";
import Link from "next/link";
import { HoloLogo } from "@/features/holo/ui/logo";
import { listLiveRooms } from "@/lib/rooms";

export const metadata: Metadata = { title: "Not found · Vibe Tribe", description: "This address is not on the map. Walk back to Tribe Center or open a room nearby." };

/** C-9: branded 404 in the holo style (brief palette), with a way back and a few rooms to visit. */
export default async function NotFound() {
  const rooms = (await listLiveRooms().catch(() => [])).filter((r) => !r.isDemo);
  const pick = rooms
    .slice()
    .sort((a, b) => b.netVotes - a.netVotes || a.slug.localeCompare(b.slug))
    .slice(0, 4);
  return (
    <main className="holo min-h-dvh bg-[#10151d] px-4 py-10 text-[#F4F1E9] sm:px-8">
      <div className="mx-auto flex max-w-3xl flex-col gap-10">
        <Link href="/" aria-label="Vibe Tribe, back to the map" className="w-fit text-[#F4F1E9]">
          <HoloLogo className="h-6 w-auto" title="" />
        </Link>
        <section className="border border-[#F4F1E9]/15 bg-[#0c1017]/80 p-6 sm:p-10" aria-labelledby="nf-title">
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#F2C06B]">Error 404 · plot not found</p>
          <h1 id="nf-title" className="mt-3 text-3xl font-semibold uppercase tracking-tight sm:text-5xl">
            This address is not on the map
          </h1>
          <p className="mt-4 max-w-xl text-[#F4F1E9]/70">
            The room may have moved, or the link has a typo. Walk back to Tribe Center, or step into one of the rooms below.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/" className="border border-[#72C6BD] bg-[#72C6BD] px-5 py-3 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#10151d] hover:bg-[#9FD8D1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F1E9]">
              Back to the map
            </Link>
            <Link href="/signup" className="border border-[#F4F1E9]/40 px-5 py-3 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[#F4F1E9] hover:border-[#F4F1E9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#72C6BD]">
              Open your own room
            </Link>
          </div>
        </section>
        {pick.length > 0 && (
          <nav aria-label="Rooms to visit">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-[#72C6BD]">Rooms to visit</p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {pick.map((r) => (
                <li key={r.slug}>
                  <Link href={`/p/${r.slug}`} className="flex items-center gap-3 border border-[#F4F1E9]/15 px-4 py-3 hover:border-[#72C6BD] focus-visible:outline-2 focus-visible:outline-[#72C6BD]">
                    <span aria-hidden className="h-2 w-2 shrink-0" style={{ background: r.profile.brand?.primary ?? "#72C6BD" }} />
                    <span className="min-w-0">
                      <span className="block font-semibold">{r.profile.name}</span>
                      <span className="block truncate text-sm text-[#F4F1E9]/60">{r.profile.tagline}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </main>
  );
}
