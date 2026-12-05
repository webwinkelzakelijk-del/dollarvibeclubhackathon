/* eslint-disable @next/next/no-img-element -- room art is always served from /api/art/<id> as <img src>, never inlined */
import type { Mainframe, Profile } from "@/lib/profile";
import { cx } from "@/components/ui/cx";

const W = 512;
const SLAB = 28;
const BAND = 11;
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
}: {
  tag?: boolean;
  artUrl: string;
  mainframe?: Mainframe;
  className?: string;
  hotspot?: boolean;
  alt?: string;
}) {
  return (
    <div className={cx("relative w-full", className)} style={{ aspectRatio: `${W} / ${H}` }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" aria-hidden>
        <ellipse cx="300" cy={H - 4} rx="250" ry="22" fill="#05070A" opacity="0.45" />
        {/* stone band (blue-grey) over earth (brown); right face darker — key light upper-left */}
        <path d={`M0 384 L256 512 L256 ${512 + SLAB} L0 ${384 + SLAB} Z`} fill="#7A5232" />
        <path d={`M256 512 L512 384 L512 ${384 + SLAB} L256 ${512 + SLAB} Z`} fill="#5C3D25" />
        <path d={`M0 384 L256 512 L256 ${512 + BAND} L0 ${384 + BAND} Z`} fill="#8796A3" />
        <path d={`M256 512 L512 384 L512 ${384 + BAND} L256 ${512 + BAND} Z`} fill="#66727E" />
        <path d={`M0 ${384 + BAND} L256 ${512 + BAND} L512 ${384 + BAND}`} fill="none" stroke="#10151D" strokeOpacity="0.35" strokeWidth="2" />
        <path d={`M0 384 L0 ${384 + SLAB} L256 ${512 + SLAB} L512 ${384 + SLAB} L512 384`} fill="none" stroke="#10151D" strokeOpacity="0.6" strokeWidth="3" strokeLinejoin="round" />
        <path d="M256 512 V540" stroke="#10151D" strokeOpacity="0.35" strokeWidth="2" />
        <path d="M256 256 L512 384 L256 512 L0 384 Z" fill="#D9D0BE" stroke="#10151D" strokeOpacity="0.35" strokeWidth="2" />
      </svg>
      <img src={artUrl} alt={alt} className="absolute left-0 top-0 w-full select-none" style={{ aspectRatio: "1 / 1" }} draggable={false} loading="lazy" />
      {hotspot && mainframe && (
        <span
          className="vt-hotspot pointer-events-none absolute rounded-md border-2 border-[#F2C06B] shadow-[0_0_18px_rgba(242,192,107,0.6)]"
          style={{
            left: `${(mainframe.x / W) * 100}%`,
            top: `${(mainframe.y / H) * 100}%`,
            width: `${(mainframe.w / W) * 100}%`,
            height: `${(mainframe.h / H) * 100}%`,
          }}
          title="Mainframe — visitors tap here to open the profile"
        >
          {tag && (
            <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#F2C06B] bg-[#10151D]/90 px-1.5 py-px text-[8px] font-semibold text-[#F2C06B] [animation:none]">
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
  return <p className={cx(className, "mb-0.5 font-bold uppercase tracking-[0.18em] text-[#9A6B1E]")}>{children}</p>;
}

/** The public profile a visitor sees after clicking the mainframe — cream card, navy ink, gold CTA. */
export function ProfileCard({ profile, compact, className }: { profile: Profile; compact?: boolean; className?: string }) {
  const p = profile;
  const loc = [p.region, p.country].filter(Boolean).join(", ");
  const t = compact
    ? { h: "text-[15px]", body: "text-[10.5px] leading-[1.5]", label: "text-[8.5px]", gap: "gap-2.5", pad: "p-3", cta: "px-2.5 py-1 text-[10px]", metric: "text-[10.5px]" }
    : { h: "text-2xl", body: "text-[13px] leading-relaxed", label: "text-[10px]", gap: "gap-4", pad: "p-5 sm:p-6", cta: "px-4 py-2 text-sm", metric: "text-[13px]" };
  return (
    <article className={cx("flex flex-col bg-[#F4F1E9] text-[#10151D]", t.gap, t.pad, className)}>
      <header className="text-center">
        <p className={cx(t.label, "font-bold uppercase tracking-[0.18em] text-[#2F7F77]")}>{p.category}</p>
        <h3 className={cx(t.h, "mt-1 font-extrabold uppercase leading-tight tracking-tight")}>{p.name}</h3>
        {p.headline && <p className={cx(t.body, "font-semibold text-[#10151D]/80")}>{p.headline}</p>}
        <p className={cx(t.body, "mt-0.5 text-[#10151D]/75")}>{p.tagline}</p>
        <p className={cx(t.body, "mt-1 text-[#10151D]/55")}>
          by {p.ownerName}
          {loc && <> · 📍 {loc}</>}
        </p>
        {p.metric && (
          <p className={cx(t.metric, "mt-1.5 font-semibold text-[#10151D]")}>
            {p.metric.value} {p.metric.label} <span className="font-normal text-[#10151D]/55">· {p.metric.asOf}</span>
          </p>
        )}
      </header>

      <div className="flex flex-col items-stretch gap-1.5">
        <span className={cx(t.cta, "rounded-full bg-gradient-to-b from-[#F6CF84] to-[#E5AE4E] text-center font-bold text-[#10151D] shadow-[0_2px_0_0_#B7832F]")}>{p.cta.label}</span>
        {p.price && <span className={cx(t.body, "text-center text-[#10151D]/65")}>{p.price}</span>}
      </div>

      <section>
        <SectionLabel className={t.label}>Story</SectionLabel>
        <p className={cx(t.body, "whitespace-pre-line text-[#10151D]/85")}>{p.story}</p>
      </section>
      {p.audience && (
        <section>
          <SectionLabel className={t.label}>Who it&apos;s for</SectionLabel>
          <p className={cx(t.body, "text-[#10151D]/85")}>{p.audience}</p>
        </section>
      )}
      {p.problem && (
        <section>
          <SectionLabel className={t.label}>Problem it solves</SectionLabel>
          <p className={cx(t.body, "text-[#10151D]/85")}>{p.problem}</p>
        </section>
      )}
      {p.featuredWork?.length > 0 && (
        <section>
          <SectionLabel className={t.label}>Featured work</SectionLabel>
          <ul className={cx("grid gap-1.5", !compact && "sm:grid-cols-2")}>
            {p.featuredWork.map((f, i) => (
              <li key={i} className="rounded-lg border border-[#10151D]/12 bg-white/50 px-2.5 py-1.5">
                <p className={cx(t.body, "font-semibold")}>{f.title}</p>
                {f.description && <p className={cx(t.body, "text-[#10151D]/60")}>{f.description}</p>}
                {f.url && <p className={cx(t.body, "truncate text-[#2F7F77]")}>{host(f.url)}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {(p.contact?.email || p.contact?.url || p.website) && (
        <section>
          <SectionLabel className={t.label}>Contact</SectionLabel>
          <div className={cx(t.body, "flex flex-wrap gap-x-3 gap-y-0.5 font-medium text-[#2F7F77]")}>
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
      className={cx("relative overflow-hidden bg-[#10151D]", className)}
      style={{
        backgroundImage:
          "radial-gradient(ellipse at 50% 40%, rgba(114,198,189,0.10), transparent 60%), linear-gradient(26.57deg, transparent 49.4%, rgba(244,241,233,0.05) 49.6%, rgba(244,241,233,0.05) 50.4%, transparent 50.6%), linear-gradient(-26.57deg, transparent 49.4%, rgba(244,241,233,0.05) 49.6%, rgba(244,241,233,0.05) 50.4%, transparent 50.6%)",
        backgroundSize: "auto, 48px 24px, 48px 24px",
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
        <div className="overflow-hidden rounded-xl border-[1.5px] border-[#F4F1E9]/35 bg-[#0B0F15] shadow-[4px_4px_0_0_#566675]">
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
              <RoomTile artUrl={artUrl} mainframe={mainframe} className="max-w-[260px]" alt={`${profile.name} room`} tag />
            </WorldBackdrop>
            <div className="min-w-0 overflow-y-auto bg-[#F4F1E9] [scrollbar-width:thin]">
              <ProfileCard profile={profile} compact />
            </div>
          </div>
        </div>
        <figcaption className="mt-2 text-center text-[11px] text-[#F4F1E9]/45">Desktop</figcaption>
      </figure>

      {/* Phone */}
      <figure className="mx-auto w-[200px]">
        <div className="relative h-[400px] overflow-hidden rounded-[30px] border-[1.5px] border-[#F4F1E9]/45 bg-[#0B0F15] p-[6px] shadow-[4px_4px_0_0_#566675]">
          <div className="absolute left-1/2 top-[10px] z-10 h-[14px] w-[64px] -translate-x-1/2 rounded-full bg-[#05070A]" aria-hidden />
          <div className="flex h-full flex-col overflow-hidden rounded-[24px] bg-[#F4F1E9]">
            <WorldBackdrop className="flex shrink-0 items-end justify-center px-6 pb-2 pt-7">
              <RoomTile artUrl={artUrl} mainframe={mainframe} className="max-w-[130px]" alt={`${profile.name} room`} />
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
