"use client";
import { useEffect, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import type { LaunchDTO } from "../types";
import { api, markInboxSeen, startPreview, useInbox, useNow, useWorldLaunches } from "./store";
import { countdown, dayLabel, localTimeOnly, parts, shortDuration, timeAgo } from "./format";
import { KIND_META, RocketGlyph } from "./icons";
import { upcomingList } from "./Hud";

/* Lazy chunk: the panels load only when the viewer opens them. */

function PanelShell({ title, children, footer, onClose }: { title: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; onClose: () => void }) {
  return (
    <div
      role="dialog"
      aria-label={typeof title === "string" ? title : undefined}
      className="vtl-card vtl-pop absolute right-0 top-[calc(100%+8px)] z-10 flex max-h-[min(60vh,520px)] w-[min(360px,calc(100vw-24px))] flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between border-b border-[#566675]/60 px-4 py-3">
        <h2 className="text-sm font-bold tracking-wide">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 grid h-9 w-9 place-items-center rounded-full text-lg text-[#F4F1E9]/70 hover:bg-white/10">
          ×
        </button>
      </div>
      <div className="vtl-scroll min-h-0 flex-1 overflow-y-auto">{children}</div>
      {footer}
    </div>
  );
}

export function UpcomingPanel({ onClose }: { onClose: () => void }) {
  const world = useWorld();
  const { launches, loaded } = useWorldLaunches();
  const now = useNow(1000);
  const list = upcomingList(launches, now);
  const go = (l: LaunchDTO) => {
    const room = world.roomBySlug(l.roomSlug);
    if (room) world.camera.focusCell(room.x, room.y, { animate: true });
    world.openProfile(l.roomSlug, "launch");
    if (window.innerWidth < 640) onClose();
  };
  return (
    <PanelShell
      title={
        <span className="flex items-center gap-2">
          <span className="text-[#F2C06B]">
            <RocketGlyph size={15} />
          </span>
          Upcoming launches
        </span>
      }
      onClose={onClose}
      footer={world.viewer?.role === "admin" ? <AdminStage launches={list} /> : null}
    >
      {!loaded ? (
        <p className="px-4 py-6 text-sm text-[#F4F1E9]/60">Loading…</p>
      ) : list.length === 0 ? (
        <p className="px-4 py-6 text-sm text-[#F4F1E9]/70">No launches scheduled yet. Owners can schedule one from their dashboard or via their agent.</p>
      ) : (
        <ul className="divide-y divide-[#566675]/40">
          {list.map((l) => {
            const s = Date.parse(l.startsAt);
            const live = now >= s;
            const left = s - now;
            return (
              <li key={l.id}>
                <button type="button" onClick={() => go(l)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/5 active:bg-white/10">
                  <div
                    className={`grid h-12 w-14 shrink-0 place-items-center rounded-lg border-2 text-center font-mono text-[12px] leading-tight tabular-nums ${
                      live ? "border-[#F2C06B] bg-[#F2C06B] text-[#10151D]" : left < 3600_000 ? "border-[#F2C06B] text-[#F2C06B]" : "border-[#566675] text-[#F4F1E9]"
                    }`}
                  >
                    {live ? (
                      <span className="text-[13px] font-black tracking-widest">LIVE</span>
                    ) : (
                      <CountCell ms={left} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-semibold uppercase tracking-[0.12em] text-[#72C6BD]">{l.roomName}</p>
                    <p className="truncate text-sm font-semibold">{l.title}</p>
                    <p className="text-xs text-[#F4F1E9]/60">
                      {live ? `Live · ends in ${shortDuration(s + l.durationMinutes * 60_000 - now)}` : `${dayLabel(l.startsAt, now)} · ${localTimeOnly(l.startsAt)}`} · {l.rsvpCount} attending
                      {l.viewerRsvp && <span className="text-[#F2C06B]"> · you&apos;re in</span>}
                    </p>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </PanelShell>
  );
}

function CountCell({ ms }: { ms: number }) {
  if (ms <= 10 * 60_000) return <span className="text-[14px] font-bold">{countdown(ms)}</span>;
  const p = parts(ms);
  const [a, b] = p.d > 0 ? [`${p.d}d`, `${String(p.h).padStart(2, "0")}h`] : [`${String(p.h).padStart(2, "0")}h`, `${String(p.m).padStart(2, "0")}m`];
  return (
    <span>
      <span className="block text-[15px] font-bold">{a}</span>
      <span className="block text-[11px] opacity-70">{b}</span>
    </span>
  );
}

/** Admin-only stage control: everyone watching sees the preview. */
function AdminStage({ launches }: { launches: LaunchDTO[] }) {
  const world = useWorld();
  const [open, setOpen] = useState(false);
  const [slug, setSlug] = useState<string>(launches[0]?.roomSlug ?? "");
  const [busy, setBusy] = useState(false);
  const fire = async () => {
    setBusy(true);
    try {
      await api("/api/launches/preview", { method: "POST", json: { slug: slug || null } });
      const room = slug ? world.roomBySlug(slug) : null;
      if (room) world.camera.focusCell(room.x, room.y, { animate: true });
      else world.camera.focusCell(0.5, 0.5, { animate: true });
    } catch (e) {
      // Fallback: still show it locally so the stage moment works.
      startPreview(slug || null);
      world.toast(`Preview only on this screen: ${(e as Error).message}`, { tone: "info" });
    } finally {
      setBusy(false);
    }
  };
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="w-full border-t border-[#566675]/50 px-4 py-2 text-left text-[11px] text-[#F4F1E9]/40 hover:text-[#F4F1E9]/80">
        ✦ Stage controls
      </button>
    );
  return (
    <div className="flex items-center gap-2 border-t border-[#566675]/50 px-3 py-2">
      <select
        value={slug}
        onChange={(e) => setSlug(e.target.value)}
        className="h-9 min-w-0 flex-1 rounded-md border border-[#566675] bg-[#10151D] px-2 text-xs"
        aria-label="Fireworks location"
      >
        <option value="">Tribe Center</option>
        {[...world.rooms].sort((a, b) => a.profile.name.localeCompare(b.profile.name)).map((r) => (
          <option key={r.slug} value={r.slug}>
            {r.profile.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={fire}
        disabled={busy}
        className="h-9 shrink-0 rounded-md bg-[#F2C06B] px-3 text-xs font-bold text-[#10151D] active:scale-95 disabled:opacity-60"
      >
        {busy ? "…" : "Preview fireworks"}
      </button>
    </div>
  );
}

/** Admins: Shift+F fires a preview over the next launch's room (stage shortcut). */
export function BellPanel({ onClose }: { onClose: () => void }) {
  const world = useWorld();
  const { inbox, loaded } = useInbox(world.viewer?.id ?? null);
  const { launches } = useWorldLaunches();
  const now = useNow(30_000);
  // Snapshot "last seen" when the panel opens so new items stay highlighted while it's open.
  const [seenAt] = useState(() => (inbox ? Date.parse(inbox.lastSeenAt) : 0));
  useEffect(() => {
    if (inbox && inbox.unread > 0) void markInboxSeen();
  }, [inbox]);
  const following = new Set(inbox?.following ?? []);
  const liveFollowed = launches.filter((l) => {
    const s = Date.parse(l.startsAt);
    return following.has(l.roomSlug) && !l.cancelled && now >= s && now < s + l.durationMinutes * 60_000;
  });
  const open = (slug: string, tab: string) => {
    const room = world.roomBySlug(slug);
    if (room) world.camera.focusCell(room.x, room.y, { animate: true });
    world.openProfile(slug, tab);
    if (window.innerWidth < 640) onClose();
  };
  return (
    <PanelShell title="From rooms you follow" onClose={onClose}>
      {liveFollowed.map((l) => (
        <button key={l.id} type="button" onClick={() => open(l.roomSlug, "launch")} className="flex w-full items-center gap-3 bg-[#F2C06B] px-4 py-3 text-left text-[#10151D]">
          <span className="vtl-dot vtl-motion" />
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-black uppercase tracking-[0.16em]">Live now · {l.roomName}</span>
            <span className="block truncate text-sm font-semibold">{l.title}</span>
          </span>
        </button>
      ))}
      {!loaded ? (
        <p className="px-4 py-6 text-sm text-[#F4F1E9]/60">Loading…</p>
      ) : !inbox || inbox.items.length === 0 ? (
        <div className="px-4 py-6 text-sm text-[#F4F1E9]/70">
          <p className="font-semibold text-[#F4F1E9]">You&apos;re all caught up.</p>
          <p className="mt-1">Follow a business from its profile to receive its launch events, milestones and updates here.</p>
        </div>
      ) : (
        <ul className="divide-y divide-[#566675]/40">
          {inbox.items.map((u) => {
            const k = KIND_META[u.kind];
            const isNew = Date.parse(u.createdAt) > seenAt;
            return (
              <li key={`${u.id}-${u.repostedBy?.slug ?? ""}`}>
                <button type="button" onClick={() => open(u.roomSlug, u.kind === "launch" ? "launch" : "updates")} className="flex w-full gap-3 px-4 py-3 text-left hover:bg-white/5">
                  <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full border border-white/15 bg-white/5" style={{ color: k.color }}>
                    <k.Icon size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em]" style={{ color: k.color }}>
                      <span className="truncate">{u.roomName}</span>
                      {isNew && <span className="rounded-full bg-[#F2C06B] px-1.5 text-[9px] font-black tracking-wider text-[#10151D]">NEW</span>}
                    </span>
                    <span className="block text-sm font-semibold leading-snug">{u.title}</span>
                    {u.body && <span className="mt-0.5 line-clamp-2 block text-xs text-[#F4F1E9]/65">{u.body}</span>}
                    <span className="mt-1 block text-[11px] text-[#F4F1E9]/45">
                      {u.repostedBy ? `Reposted by ${u.repostedBy.name} · ` : ""}
                      {timeAgo(u.createdAt, now)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </PanelShell>
  );
}
