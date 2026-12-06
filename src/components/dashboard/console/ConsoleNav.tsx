"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { cx } from "@/components/ui/cx";
import { LogoMark } from "@/components/ui/Logo";

export type NavFlags = { kits: boolean; launches: boolean; poll: boolean; upload: boolean; showcase?: boolean; space?: boolean; building?: boolean; live?: boolean };
type Item = { href: string; label: string; icon: ReactNode; badge?: number; children?: { href: string; label: string }[] };

const I = (d: ReactNode) => (
  <svg viewBox="0 0 20 20" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);
const ICON = {
  home: I(<path d="M3 9.5 10 3.5l7 6V17h-4.5v-4.5h-5V17H3Z" />),
  room: I(<path d="M10 2.8 17.5 6.6 10 10.4 2.5 6.6Zm-7.5 3.8v6.8L10 17.2l7.5-3.8V6.6M10 10.4v6.8" />),
  build: I(<path d="M12.5 3.5a4 4 0 0 0-4.9 5.2L3.2 13.1a1.6 1.6 0 1 0 2.3 2.3l4.4-4.4a4 4 0 0 0 5.2-4.9l-2.4 2.4-2.1-.6-.6-2.1Z" />),
  launch: I(<path d="M4 6h12v10.5H4Zm0 3.5h12M7.5 3.5v4M12.5 3.5v4" />),
  poll: I(<path d="M4 16.5V10m4 6.5V5m4 11.5v-4m4 4V7.5" />),
  analytics: I(<path d="M3 16.5h14M5 13l3.5-4 3 2.5L16 5.5" />),
  leads: I(<path d="M3 5.5h14v10H3Zm0 0 7 5.5 7-5.5" />),
  plan: I(<path d="M3.5 6.5h13v8.5h-13Zm0 3h13M6.5 12.5h2" />),
  settings: I(<path d="M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm6.2-1.3.9 1.5-1.6 2.7-1.7-.3-1.4 1-.6 1.6H8.2l-.6-1.6-1.4-1-1.7.3-1.6-2.7.9-1.5V8.8L2.9 7.3l1.6-2.7 1.7.3 1.4-1 .6-1.6h3.6l.6 1.6 1.4 1 1.7-.3 1.6 2.7-.9 1.5Z" />),
};

export function ConsoleNav({
  flags,
  plan,
  liveSlug,
  newLeads,
  variant,
}: {
  flags: NavFlags;
  plan: string | null;
  liveSlug: string | null;
  newLeads: number;
  variant: "sidebar" | "bar";
}) {
  const path = usePathname();
  const [hash, setHash] = useState("");
  useEffect(() => {
    const h = () => setHash(window.location.hash);
    h();
    window.addEventListener("hashchange", h);
    return () => window.removeEventListener("hashchange", h);
  }, [path]);

  const items: Item[] = [
    { href: "/dashboard", label: "Overview", icon: ICON.home },
    { href: "/dashboard/room", label: "My room", icon: ICON.room },
    {
      href: "/dashboard/build",
      label: "Build",
      icon: ICON.build,
      children: [
        { href: "/dashboard/build#mcp", label: "MCP" },
        { href: "/dashboard/build#api", label: "API key" },
        { href: "/dashboard/agent-live", label: "Live build" },
        ...(flags.kits ? [{ href: "/dashboard/kits", label: "Kits" }] : []),
        ...(flags.upload ? [{ href: "/dashboard/upload", label: "PDF + PNG" }] : []),
      ],
    },
    ...(flags.space ? [{ href: "/dashboard/space", label: "Space editor", icon: ICON.room }] : []),
    { href: "/dashboard/space/room", label: "Brand space 3D", icon: ICON.room },
    ...(flags.building ? [{ href: "/dashboard/building", label: "Building", icon: ICON.build }] : []),
    { href: "/dashboard/flag", label: "Flag", icon: ICON.build }, // FLAGS lane: rooftop brand flag
    { href: "/dashboard/links", label: "Links & files", icon: ICON.launch }, // F-4: socials, downloads, hours
    ...(flags.showcase ? [{ href: "/dashboard/showcase", label: "Showcase", icon: ICON.analytics }] : []),
    ...(flags.live ? [{ href: "/dashboard/live", label: "Live & doorbell", icon: ICON.room }] : []),
    ...(flags.launches ? [{ href: "/dashboard/launches", label: "Launches", icon: ICON.launch }] : []),
    ...(flags.poll ? [{ href: "/dashboard/poll", label: "Polls", icon: ICON.poll }] : []),
    { href: "/dashboard/analytics", label: "Analytics", icon: ICON.analytics },
    { href: "/dashboard/leads", label: "Leads", icon: ICON.leads, badge: newLeads },
    { href: "/dashboard/plan", label: "Plan", icon: ICON.plan },
    { href: "/dashboard/settings", label: "Settings", icon: ICON.settings },
  ];
  // segment match: /dashboard/build must not light up on /dashboard/building
  const under = (href: string) => path === href || path.startsWith(href + "/");
  const buildChild = (href: string) => (href.includes("#") ? path === href.split("#")[0] && hash === "#" + href.split("#")[1] : under(href));
  const isActive = (it: Item) =>
    it.href === "/dashboard" ? path === "/dashboard" : under(it.href) || !!it.children?.some((c) => !c.href.includes("#") && under(c.href));

  if (variant === "bar") {
    const flat = items.flatMap((it) => (it.children ? [{ ...it, children: undefined }, ...it.children.filter((c) => !c.href.includes("#")).map((c) => ({ href: c.href, label: c.label, icon: null }))] : [it]));
    return (
      <nav aria-label="Owner console" className="flex gap-1 overflow-x-auto px-4 py-2 [scrollbar-width:none]">
        {flat.map((it) => {
          const active = it.href === "/dashboard" ? path === "/dashboard" : under(it.href);
          return (
            <Link
              key={it.href}
              href={it.href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] transition-colors",
                active ? "border-[#9FD8D1]/50 bg-[#9FD8D1]/10 font-semibold text-[#F4F1E9]" : "border-white/10 text-[#F4F1E9]/65",
              )}
            >
              {it.label}
              {"badge" in it && !!it.badge && <span className="rounded-full bg-gradient-to-b from-[#72c6bd] to-[#4f9e96] px-1.5 text-[10px] font-bold text-[#10151D]">{it.badge}</span>}
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <nav aria-label="Owner console" className="flex h-full flex-col gap-1 px-3 py-5">
      <p className="flex items-center gap-2 px-3 pb-2 hp-label text-[#F4F1E9]/40">
        <LogoMark className="!h-5 !w-5 opacity-80" />
        Owner console
      </p>
      {items.map((it) => {
        const active = isActive(it);
        return (
          <div key={it.href}>
            <Link
              href={it.href}
              aria-current={active && !it.children ? "page" : undefined}
              className={cx(
                "group flex items-center gap-3 rounded-[3px] px-3 py-2 text-[14px] transition-colors",
                active ? "bg-white/[0.07] font-semibold text-[#F4F1E9] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]" : "text-[#F4F1E9]/65 hover:bg-white/[0.04] hover:text-[#F4F1E9]",
              )}
            >
              <span className={active ? "text-[#9FD8D1]" : "text-[#F4F1E9]/50 group-hover:text-[#F4F1E9]/80"}>{it.icon}</span>
              {it.label}
              {!!it.badge && <span className="ml-auto rounded-full bg-gradient-to-b from-[#72c6bd] to-[#4f9e96] px-1.5 py-px text-[10.5px] font-bold text-[#10151D]">{it.badge}</span>}
            </Link>
            {it.children && (active || under("/dashboard/build")) && (
              <div className="ml-[22px] mt-0.5 flex flex-col border-l border-white/10 pl-3">
                {it.children.map((c) => (
                  <Link
                    key={c.href}
                    href={c.href}
                    className={cx("rounded-[2px] px-2.5 py-1.5 text-[13px] transition-colors", buildChild(c.href) ? "text-[#F4F1E9]" : "text-[#F4F1E9]/50 hover:text-[#F4F1E9]")}
                  >
                    {c.label}
                  </Link>
                ))}
              </div>
            )}
          </div>
        );
      })}

      <div className="mt-auto space-y-2 pt-6">
        {liveSlug && (
          <Link href={`/p/${liveSlug}`} className="flex items-center gap-2 rounded-[3px] px-3 py-2 text-[13px] text-[#72C6BD] hover:bg-white/[0.04]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#72C6BD] shadow-[0_0_8px_#72C6BD]" />
            Your room is live
          </Link>
        )}
        <Link href="/dashboard/plan" className="block rounded-[3px] border border-white/10 bg-white/[0.03] px-3 py-3 hover:border-white/20">
          <p className="text-[11px] hp-mono uppercase tracking-[0.12em] text-[#F4F1E9]/45">Plan</p>
          <p className="mt-0.5 text-sm font-semibold capitalize">{plan ?? "No plan yet"}</p>
          {plan !== "pro" && plan !== "flagship" && <p className="mt-1 text-[12px] font-semibold text-[#9FD8D1]">Upgrade to Pro →</p>}
        </Link>
      </div>
    </nav>
  );
}
