import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/ui/SiteHeader";
import "@/components/ui/ui.css";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getPublicCollection } from "@/features/discovery/collections";
import { CopyLink } from "./copy-link";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const c = await getPublicCollection(id, null);
  if (!c) return { title: "Collection not found · Vibe Tribe" };
  return {
    title: `${c.name} · a Vibe Tribe collection`,
    description: c.description || `${c.rooms.length} rooms on Vibe Tribe, collected by ${c.ownerName}.`,
  };
}

/** Public collection page (Lane H). */
export default async function CollectionPage({ params }: Props) {
  const { id } = await params;
  const c = await getPublicCollection(id, await getCurrentUser());
  if (!c) notFound();
  const mapHref = c.rooms.length ? `/?highlight=${c.rooms.map((r) => encodeURIComponent(r.slug)).join(",")}` : "/";
  const countries = [...new Set(c.rooms.map((r) => r.profile.country))];

  return (
    <div className="vt-page">
    <SiteHeader />
    <main>
      <div className="mx-auto max-w-5xl px-4 pb-20 pt-6 sm:px-6">
        <nav className="flex items-center justify-between gap-3">
          <Link href="/" className="text-sm font-semibold tracking-[0.18em] text-[#9FD8D1] uppercase">
            Vibe Tribe
          </Link>
          <CopyLink />
        </nav>

        <header className="mt-10 sm:mt-14">
          <p className="text-xs font-bold tracking-[0.2em] text-[#72C6BD] uppercase">Collection · by {c.ownerName}</p>
          <h1 className="mt-3 text-4xl font-extrabold leading-tight sm:text-5xl">{c.name}</h1>
          {c.description && <p className="mt-3 max-w-2xl text-lg leading-relaxed text-[#F4F1E9]/80">{c.description}</p>}
          <p className="mt-3 text-sm text-[#F4F1E9]/60">
            {c.rooms.length} room{c.rooms.length === 1 ? "" : "s"}
            {countries.length ? ` · ${countries.join(", ")}` : ""}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href={mapHref}
              className="inline-flex h-12 items-center gap-2 rounded-full px-6 font-bold text-[#1b1407] shadow-[0_8px_24px_rgba(114,198,189,.3)] transition hover:brightness-105 active:scale-[.98]"
              style={{ background: "linear-gradient(180deg,#F7D68F 0%,#9FD8D1 45%,#D99A3E 100%)" }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M3.5 6.5 9 4l6 2.5L20.5 4v13.5L15 20l-6-2.5-5.5 2.5Z" />
                <path d="M9 4v13.5M15 6.5V20" />
              </svg>
              Open on the map
            </Link>
          </div>
        </header>

        {c.rooms.length === 0 ? (
          <p className="mt-12 rounded-[3px] border border-[#F4F1E9]/15 bg-[#F4F1E9]/5 p-8 text-center text-[#F4F1E9]/75">
            This collection is empty for now.{c.isMine ? " Open a room's profile on the map and tap Collect to add it." : ""}
          </p>
        ) : (
          <ol className="mt-12 grid gap-5 sm:grid-cols-2">
            {c.rooms.map((r, i) => {
              const p = r.profile;
              return (
                <li key={r.slug} className="group relative overflow-hidden rounded-[3px] border border-[#F4F1E9]/12 bg-[#171d26]/80 shadow-[0_16px_40px_rgba(8,11,16,.45)] backdrop-blur">
                  <div className="relative grid h-56 place-items-center" style={{ background: "radial-gradient(ellipse at 50% 78%, rgba(114,198,189,.18), transparent 65%)" }}>
                    <span className="absolute left-4 top-4 grid h-8 w-8 place-items-center rounded-full bg-gradient-to-b from-[#72c6bd] to-[#4f9e96] text-sm font-extrabold text-[#10151D]">{i + 1}</span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r.artUrl} alt={`${p.name}'s room`} width={224} height={224} className="h-56 w-56 max-w-none object-contain transition duration-500 group-hover:-translate-y-1 motion-reduce:transition-none" loading="lazy" />
                  </div>
                  <div className="p-5 pt-3">
                    <h2 className="text-xl font-bold">{p.name}</h2>
                    <p className="mt-0.5 text-sm text-[#F4F1E9]/60">
                      {p.category} · {[p.region, p.country].filter(Boolean).join(", ")}
                    </p>
                    <p className="mt-3 leading-relaxed text-[#F4F1E9]/85">{p.tagline}</p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Link href={`/?highlight=${encodeURIComponent(r.slug)}`} className="inline-flex h-10 items-center rounded-full border border-[#F4F1E9]/25 px-4 text-sm font-semibold hover:border-[#9FD8D1]/70 hover:text-[#9FD8D1]">
                        Find on the map
                      </Link>
                      <a href={p.cta.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center rounded-full px-4 text-sm font-semibold text-[#72C6BD] hover:underline">
                        {p.cta.label} ↗
                      </a>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {c.missing > 0 && <p className="mt-6 text-sm text-[#F4F1E9]/50">{c.missing} room(s) in this collection are not on the map right now.</p>}
      </div>
    </main>
    </div>
  );
}
