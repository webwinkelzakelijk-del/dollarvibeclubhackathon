/* eslint-disable @next/next/no-img-element -- room art is always served from /api/art/<id> as <img src>, never inlined */
import type { Mainframe, Profile } from "@/lib/profile";
import { cx } from "@/components/ui/cx";

const W = 512;
const SLAB = 28;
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
  alt = "Room art",
}: {
  artUrl: string;
  mainframe?: Mainframe;
  className?: string;
  hotspot?: boolean;
  alt?: string;
}) {
  return (
    <div className={cx("relative w-full", className)} style={{ aspectRatio: `${W} / ${H}` }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" aria-hidden>
        <ellipse cx="300" cy={H - 6} rx="250" ry="22" fill="#05070A" opacity="0.45" />
        <path d={`M0 384 L256 512 L256 ${512 + SLAB} L0 ${384 + SLAB} Z`} fill="#1C2532" stroke="#F4F1E9" strokeOpacity="0.55" strokeWidth="3" strokeLinejoin="round" />
        <path d={`M256 512 L512 384 L512 ${384 + SLAB} L256 ${512 + SLAB} Z`} fill="#141B25" stroke="#F4F1E9" strokeOpacity="0.55" strokeWidth="3" strokeLinejoin="round" />
        <path d="M256 256 L512 384 L256 512 L0 384 Z" fill="#18202B" stroke="#F4F1E9" strokeOpacity="0.25" strokeWidth="2" strokeDasharray="8 8" />
      </svg>
      <img src={artUrl} alt={alt} className="absolute left-0 top-0 w-full select-none" style={{ aspectRatio: "1 / 1" }} draggable={false} loading="lazy" />
      {hotspot && mainframe && (
        <span
          className="vt-hotspot pointer-events-none absolute rounded-md border-2 border-[#72C6BD] shadow-[0_0_18px_rgba(114,198,189,0.55)]"
          style={{
            left: `${(mainframe.x / W) * 100}%`,
            top: `${(mainframe.y / H) * 100}%`,
            width: `${(mainframe.w / W) * 100}%`,
            height: `${(mainframe.h / H) * 100}%`,
          }}
          title="Mainframe — visitors tap here to open the profile"
        />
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

/** The public profile a visitor sees after clicking the mainframe. */
export function ProfileCard({ profile, compact, className }: { profile: Profile; compact?: boolean; className?: string }) {
  const p = profile;
  const loc = [p.region, p.country].filter(Boolean).join(", ");
  const t = compact
    ? { h: "text-[15px]", body: "text-[10.5px] leading-[1.5]", label: "text-[8.5px]", gap: "gap-2.5", pad: "p-3", cta: "px-2.5 py-1 text-[10px]" }
    : { h: "text-xl", body: "text-[13px] leading-relaxed", label: "text-[10px]", gap: "gap-4", pad: "p-5", cta: "px-4 py-2 text-sm" };
  const Label = ({ children }: { children: string }) => <p className={cx(t.label, "mb-0.5 font-semibold uppercase tracking-[0.18em] text-[#F2C06B]/85")}>{children}</p>;
  return (
    <article className={cx("flex flex-col text-[#F4F1E9]", t.gap, t.pad, className)}>
      <header>
        <p className={cx(t.label, "font-semibold uppercase tracking-[0.18em] text-[#72C6BD]")}>
          {p.category}
          {loc && <span className="text-[#F4F1E9]/50"> · {loc}</span>}
        </p>
        <h3 className={cx(t.h, "mt-1 font-semibold leading-tight")}>{p.headline || p.name}</h3>
        {p.headline && <p className={cx(t.body, "font-medium text-[#F4F1E9]/85")}>{p.name}</p>}
        <p className={cx(t.body, "mt-0.5 text-[#F4F1E9]/70")}>{p.tagline}</p>
        <p className={cx(t.body, "mt-1 text-[#F4F1E9]/50")}>by {p.ownerName}</p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <span className={cx(t.cta, "rounded-md bg-[#F2C06B] font-semibold text-[#10151D] shadow-[2px_2px_0_0_#566675]")}>{p.cta.label} →</span>
        {p.price && <span className={cx(t.cta, "rounded-md border border-[#F4F1E9]/25 text-[#F4F1E9]/85")}>{p.price}</span>}
      </div>

      {p.metric && (
        <div className="rounded-lg border border-[#72C6BD]/35 bg-[#72C6BD]/[0.07] px-3 py-2">
          <p className={cx(compact ? "text-base" : "text-2xl", "font-semibold text-[#72C6BD]")}>{p.metric.value}</p>
          <p className={cx(t.body, "text-[#F4F1E9]/70")}>
            {p.metric.label} <span className="text-[#F4F1E9]/45">· as of {p.metric.asOf}</span>
          </p>
        </div>
      )}

      <section>
        <Label>Story</Label>
        <p className={cx(t.body, "whitespace-pre-line text-[#F4F1E9]/85")}>{p.story}</p>
      </section>
      {p.audience && (
        <section>
          <Label>Who it&apos;s for</Label>
          <p className={cx(t.body, "text-[#F4F1E9]/85")}>{p.audience}</p>
        </section>
      )}
      {p.problem && (
        <section>
          <Label>Problem it solves</Label>
          <p className={cx(t.body, "text-[#F4F1E9]/85")}>{p.problem}</p>
        </section>
      )}
      {p.featuredWork?.length > 0 && (
        <section>
          <Label>Featured work</Label>
          <ul className={cx("grid gap-1.5", !compact && "sm:grid-cols-2")}>
            {p.featuredWork.map((f, i) => (
              <li key={i} className="rounded-md border border-[#F4F1E9]/12 bg-[#0B0F15]/60 px-2.5 py-1.5">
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
          <Label>Contact</Label>
          <div className={cx(t.body, "flex flex-wrap gap-x-3 gap-y-0.5 text-[#72C6BD]")}>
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
              <RoomTile artUrl={artUrl} mainframe={mainframe} className="max-w-[260px]" alt={`${profile.name} room`} />
            </WorldBackdrop>
            <div className="min-w-0 overflow-y-auto border-l border-[#F4F1E9]/15 bg-[#151C26] [scrollbar-width:thin]">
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
          <div className="flex h-full flex-col overflow-hidden rounded-[24px] bg-[#151C26]">
            <WorldBackdrop className="flex shrink-0 items-end justify-center px-6 pb-2 pt-7">
              <RoomTile artUrl={artUrl} mainframe={mainframe} className="max-w-[130px]" alt={`${profile.name} room`} />
            </WorldBackdrop>
            <div className="min-h-0 flex-1 overflow-y-auto border-t border-[#F4F1E9]/15 [scrollbar-width:none]">
              <ProfileCard profile={profile} compact />
            </div>
          </div>
        </div>
        <figcaption className="mt-2 text-center text-[11px] text-[#F4F1E9]/45">Phone</figcaption>
      </figure>
    </div>
  );
}
