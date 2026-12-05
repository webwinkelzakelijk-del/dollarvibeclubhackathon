/* eslint-disable @next/next/no-img-element -- room art is always served from /api/art/<id> as <img src>, never inlined */
import type { Mainframe, Profile } from "@/lib/profile";
import { cx } from "@/components/ui/cx";

const W = 512;
const SLAB = 28;
const GOLD = "#9FD8D1";

/** Readable ink (navy or white) on top of a brand colour. */
export function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#10151d" : "#FFFFFF";
}
export const brandColor = (p: Profile) => p.brand?.primary ?? GOLD;
const H = W + SLAB;

/**
 * One room as it sits in the world: the 512x512 art over the slab the world renderer adds,
 * with the clickable mainframe hotspot pulsing. Art is ALWAYS an <img src>, never inline SVG.
 */
export function RoomTile({
  artUrl,
  mainframe,
  className,
  hotspot = true,
  tag = false,
  alt = "Room art",
  brand,
}: {
  tag?: boolean;
  brand?: string;
  artUrl: string;
  mainframe?: Mainframe;
  className?: string;
  hotspot?: boolean;
  alt?: string;
}) {
  const edge = brand ?? GOLD;
  return (
    <div className={cx("relative w-full", className)} style={{ aspectRatio: `${W} / ${H}` }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" aria-hidden>
        <ellipse cx="270" cy={H - 2} rx="250" ry="20" fill="#000" opacity="0.4" />
        {/* dark-glass plinth with a thin light edge in the brand colour */}
        <path d={`M0 384 L256 512 L256 ${512 + SLAB} L0 ${384 + SLAB} Z`} fill="#182231" />
        <path d={`M256 512 L512 384 L512 ${384 + SLAB} L256 ${512 + SLAB} Z`} fill="#111925" />
        <path d={`M0 ${384 + SLAB} L256 ${512 + SLAB} L512 ${384 + SLAB}`} fill="none" stroke={edge} strokeOpacity="0.35" strokeWidth="2" />
        <path d="M0 384 L256 512 L512 384" fill="none" stroke={edge} strokeWidth="3" className="vt-breathe" style={{ filter: `drop-shadow(0 0 6px ${edge})` }} />
        <path d="M256 512 V540" stroke="#F4F1E9" strokeOpacity="0.12" strokeWidth="2" />
        <path d="M256 256 L512 384 L256 512 L0 384 Z" fill="#1C2636" stroke="#F4F1E9" strokeOpacity="0.18" strokeWidth="2" />
      </svg>
      <img src={artUrl} alt={alt} className="absolute left-0 top-0 w-full select-none" style={{ aspectRatio: "1 / 1" }} draggable={false} loading="lazy" />
      {hotspot && mainframe && (
        <span
          className="vt-hotspot pointer-events-none absolute rounded-md border-2"
          style={{
            left: `${(mainframe.x / W) * 100}%`,
            top: `${(mainframe.y / H) * 100}%`,
            width: `${(mainframe.w / W) * 100}%`,
            height: `${(mainframe.h / H) * 100}%`,
            borderColor: edge,
            boxShadow: `0 0 18px ${edge}`,
          }}
          title="Mainframe — visitors tap here to open the profile"
        >
          {tag && (
            <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/20 bg-[#10151d]/90 px-1.5 py-px text-[8px] font-semibold text-white">
              Meet the owner
            </span>
          )}
        </span>
      )}
    </div>
  );
}

function host(url?: string) {
  if (!url) return "";
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function SectionLabel({ children, className }: { children: string; className: string }) {
  return <p className={cx(className, "mb-0.5 font-bold hp-mono uppercase tracking-[0.12em] text-[#9FD8D1]/70")}>{children}</p>;
}

/** The public profile a visitor sees after clicking the mainframe — HOLO dark card, ice ink, brand-colour CTA. */
export function ProfileCard({ profile, compact, className }: { profile: Profile; compact?: boolean; className?: string }) {
  const p = profile;
  const loc = [p.region, p.country].filter(Boolean).join(", ");
  const brand = brandColor(p);
  const t = compact
    ? { h: "text-[15px]", body: "text-[10.5px] leading-[1.5]", label: "text-[8.5px]", gap: "gap-2.5", pad: "p-3", cta: "px-2.5 py-1 text-[10px]", metric: "text-[10.5px]" }
    : { h: "text-2xl", body: "text-[13px] leading-relaxed", label: "text-[10px]", gap: "gap-4", pad: "p-5 sm:p-6", cta: "px-4 py-2 text-sm", metric: "text-[13px]" };
  return (
    <article className={cx("relative flex flex-col bg-[#10151d] text-[#F4F1E9] [background-image:linear-gradient(180deg,rgba(114,198,189,0.10),transparent_40%)]", t.gap, t.pad, className)} style={{ borderTop: `2px solid ${brand}`, boxShadow: `inset 0 12px 30px -24px ${brand}` }}>
      <header className="text-center">
        {p.brand?.logo && (
          <img src={p.brand.logo} alt="" className={cx("mx-auto mb-2 rounded-[2px] object-contain", compact ? "h-7 w-7" : "h-12 w-12")} />
        )}
        <p className={cx(t.label, "inline-flex items-center gap-1.5 font-bold hp-mono uppercase tracking-[0.12em] text-[#F4F1E9]/60")}>
          <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: brand }} />
          {p.category}
        </p>
        <h3 className={cx(t.h, "mt-1 font-extrabold uppercase leading-tight tracking-tight [text-shadow:0_0_16px_rgba(114,198,189,0.5)]")}>{p.name}</h3>
        {p.headline && <p className={cx(t.body, "font-semibold text-[#F4F1E9]/80")}>{p.headline}</p>}
        <p className={cx(t.body, "mt-0.5 text-[#F4F1E9]/75")}>{p.tagline}</p>
        <p className={cx(t.body, "mt-1 text-[#F4F1E9]/55")}>
          by {p.ownerName}
          {loc && <> · 📍 {loc}</>}
        </p>
        {p.metric && (
          <p className={cx(t.metric, "mt-1.5 font-semibold text-[#9FD8D1]")}>
            {p.metric.value} {p.metric.label} <span className="font-normal text-[#F4F1E9]/55">· {p.metric.asOf}</span>
          </p>
        )}
      </header>

      <div className="flex flex-col items-stretch gap-1.5">
        <span className={cx(t.cta, "hp-mono text-center font-semibold uppercase tracking-[0.12em] [clip-path:polygon(8px_0,100%_0,100%_calc(100%-8px),calc(100%-8px)_100%,0_100%,0_8px)]")} style={{ background: brand, color: inkOn(brand) }}>
          {p.cta.label}
        </span>
        {p.price && <span className={cx(t.body, "text-center text-[#F4F1E9]/65")}>{p.price}</span>}
      </div>

      <section>
        <SectionLabel className={t.label}>Story</SectionLabel>
        <p className={cx(t.body, "whitespace-pre-line text-[#F4F1E9]/85")}>{p.story}</p>
      </section>
      {p.audience && (
        <section>
          <SectionLabel className={t.label}>Who it&apos;s for</SectionLabel>
          <p className={cx(t.body, "text-[#F4F1E9]/85")}>{p.audience}</p>
        </section>
      )}
      {p.problem && (
        <section>
          <SectionLabel className={t.label}>Problem it solves</SectionLabel>
          <p className={cx(t.body, "text-[#F4F1E9]/85")}>{p.problem}</p>
        </section>
      )}
      {p.featuredWork?.length > 0 && (
        <section>
          <SectionLabel className={t.label}>Featured work</SectionLabel>
          <ul className={cx("grid gap-1.5", !compact && "sm:grid-cols-2")}>
            {p.featuredWork.map((f, i) => (
              <li key={i} className="border border-[#9FD8D1]/20 bg-[#9FD8D1]/[0.05] px-2.5 py-1.5">
                <p className={cx(t.body, "font-semibold")}>{f.title}</p>
                {f.description && <p className={cx(t.body, "text-[#F4F1E9]/60")}>{f.description}</p>}
                {f.url && <p className={cx(t.body, "truncate text-[#72C6BD]")}>{host(f.url)}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {(p.contact?.email || p.contact?.url || p.website) && (
        <section>
          <SectionLabel className={t.label}>Contact</SectionLabel>
          <div className={cx(t.body, "flex flex-wrap gap-x-3 gap-y-0.5 font-medium text-[#72C6BD]")}>
            {p.contact?.email && <span>{p.contact.email}</span>}
            {p.contact?.url && <span>{p.contact.label || host(p.contact.url)}</span>}
            {p.website && <span>{host(p.website)}</span>}
          </div>
        </section>
      )}
    </article>
  );
}

function WorldBackdrop({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cx("relative overflow-hidden bg-[#10151d]", className)}
      style={{
        backgroundImage:
          "radial-gradient(ellipse at 50% 55%, rgba(86,102,117,0.18), transparent 65%), linear-gradient(180deg, #0C1017, #10151d)",
      }}
    >
      {children}
    </div>
  );
}

/**
 * Desktop + phone frames side by side: how visitors will see this version once it's live.
 */
export function DevicePreviews({ artUrl, mainframe, profile, slug, className }: { artUrl: string; mainframe: Mainframe; profile: Profile; slug?: string; className?: string }) {
  const url = `vibetribe/p/${slug ?? "your-room"}`;
  return (
    <div className={cx("grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_200px]", className)}>
      {/* Desktop */}
      <figure className="min-w-0">
        <div className="overflow-hidden rounded-[3px] border border-white/10 bg-[#0C1017] shadow-[0_30px_60px_-30px_rgba(0,0,0,0.9)]">
          <div className="flex items-center gap-2 border-b border-[#F4F1E9]/15 px-3 py-2">
            <span className="flex gap-1.5" aria-hidden>
              <span className="h-2.5 w-2.5 rounded-full border border-[#F4F1E9]/40" />
              <span className="h-2.5 w-2.5 rounded-full border border-[#F4F1E9]/40" />
              <span className="h-2.5 w-2.5 rounded-full border border-[#F4F1E9]/40" />
            </span>
            <span className="mx-auto max-w-[70%] truncate rounded-md bg-[#F4F1E9]/[0.06] px-3 py-0.5 font-mono text-[10px] text-[#F4F1E9]/55">{url}</span>
          </div>
          <div className="grid h-[320px] grid-cols-[1.05fr_1fr] sm:h-[340px]">
            <WorldBackdrop className="flex items-center justify-center p-4">
              <RoomTile artUrl={artUrl} mainframe={mainframe} className="max-w-[260px]" alt={`${profile.name} room`} tag brand={brandColor(profile)} />
            </WorldBackdrop>
            <div className="min-w-0 overflow-y-auto bg-[#10151d] [scrollbar-width:thin]">
              <ProfileCard profile={profile} compact />
            </div>
          </div>
        </div>
        <figcaption className="mt-2 text-center text-[11px] text-[#F4F1E9]/45">Desktop</figcaption>
      </figure>

      {/* Phone */}
      <figure className="mx-auto w-[200px]">
        <div className="relative h-[400px] overflow-hidden rounded-[30px] border border-white/15 bg-[#0C1017] p-[6px] shadow-[0_30px_60px_-30px_rgba(0,0,0,0.9)]">
          <div className="absolute left-1/2 top-[10px] z-10 h-[14px] w-[64px] -translate-x-1/2 rounded-full bg-[#05070A]" aria-hidden />
          <div className="flex h-full flex-col overflow-hidden rounded-[3px] bg-[#10151d]">
            <WorldBackdrop className="flex shrink-0 items-end justify-center px-6 pb-2 pt-7">
              <RoomTile artUrl={artUrl} mainframe={mainframe} className="max-w-[130px]" alt={`${profile.name} room`} brand={brandColor(profile)} />
            </WorldBackdrop>
            <div className="min-h-0 flex-1 overflow-y-auto rounded-t-[18px] [scrollbar-width:none]">
              <ProfileCard profile={profile} compact />
            </div>
          </div>
        </div>
        <figcaption className="mt-2 text-center text-[11px] text-[#F4F1E9]/45">Phone</figcaption>
      </figure>
    </div>
  );
}
