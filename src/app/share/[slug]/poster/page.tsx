import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getShareRoom } from "@/features/share/server/data";
import { hostOf, requestOrigin } from "@/features/share/server/origin";
import { qrSvg } from "@/features/share/qr";
import { brandTone } from "@/features/share/brand";
import { PrintButton } from "./PrintButton";
import "./poster.css";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const room = await getShareRoom(slug.toLowerCase());
  const metadataBase = new URL(await requestOrigin());
  if (!room) return { metadataBase, title: "Poster · Vibe Tribe" };
  return {
    metadataBase,
    title: `${room.profile.name} poster · Vibe Tribe`,
    robots: { index: false },
    openGraph: { images: [{ url: `/api/og/${room.slug}`, width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", images: [`/api/og/${room.slug}`] },
  };
}

function fmtDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export default async function PosterPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const room = await getShareRoom(slug.toLowerCase());
  if (!room) notFound();
  const size = sp.size === "letter" ? "letter" : "a4";
  const origin = await requestOrigin();
  const url = `${origin}/p/${room.slug}`;
  const p = room.profile;
  const tone = brandTone(p);
  const where = [p.region, p.country].filter(Boolean).join(", ");
  const qr = qrSvg(url, { size: 600, margin: 2 });

  return (
    <main className={`poster-screen size-${size}`} style={{ ["--brand" as string]: tone.primary, ["--brand-dark" as string]: tone.onDark }}>
      {/* @page size must be global and static per document */}
      <style>{`@page{size:${size === "letter" ? "letter" : "A4"} portrait;margin:0}`}</style>
      <nav className="poster-toolbar" aria-label="Poster options">
        <a className="poster-btn" href={`/p/${room.slug}`}>← Back to room</a>
        <div className="poster-seg" role="group" aria-label="Paper size">
          <a href="?size=a4" aria-current={size === "a4" ? "true" : undefined}>A4</a>
          <a href="?size=letter" aria-current={size === "letter" ? "true" : undefined}>US Letter</a>
        </div>
        <PrintButton />
      </nav>

      <article className="poster-sheet">
        <header className="poster-top">
          <div className="poster-brand">
            <svg viewBox="0 0 40 40" aria-hidden>
              <path d="M20 4 L38 13 L20 22 L2 13 Z" fill="#10151D" stroke="#F4F1E9" strokeWidth="2.4" strokeLinejoin="round" />
              <path d="M2 13 L2 20 L20 29 L20 22 Z M38 13 L38 20 L20 29 L20 22 Z" fill="#566675" stroke="#F4F1E9" strokeWidth="2.4" strokeLinejoin="round" />
              <rect x="15" y="5" width="10" height="7" rx="1.5" fill="#72C6BD" />
            </svg>
            <span>
              vibe<em>tribe</em>
            </span>
          </div>
          <div className="poster-kicker">
            {tone.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={tone.logo} alt="" className="poster-logo" />
            ) : (
              <i />
            )}
            {p.category}
          </div>
        </header>

        <div className="poster-hero">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/share/room/${room.slug}`} alt={`${p.name}'s room`} />
        </div>

        <section className="poster-copy">
          <h1>{p.name}</h1>
          <p className="poster-tagline">{p.tagline}</p>
          <p className="poster-by">
            {p.ownerName}
            {where ? ` · ${where}` : ""}
          </p>
          {p.metric && (
            <p className="poster-metric">
              <b>{p.metric.value}</b> {p.metric.label} <span>as of {fmtDate(p.metric.asOf)}</span>
            </p>
          )}
        </section>

        <footer className="poster-cta">
          <div className="poster-qr" role="img" aria-label={`QR code for ${url}`} dangerouslySetInnerHTML={{ __html: qr }} />
          <div className="poster-cta-text">
            <div className="poster-cta-big">Visit my room in Vibe Tribe</div>
            <div className="poster-cta-small">Scan the code to step inside, meet {p.ownerName} and leave an upvote.</div>
            <div className="poster-url">{hostOf(url)}</div>
          </div>
        </footer>
      </article>
    </main>
  );
}
