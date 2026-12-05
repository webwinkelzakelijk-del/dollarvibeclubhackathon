"use client";
import { useEffect, useRef, useState } from "react";
import { useWorld } from "@/extensions/world-context";
import type { LaunchDTO } from "../types";
import dynamic from "next/dynamic";
import { api, startPreview, useInbox, useLaunchEvents, useNow, useWorldLaunches } from "./store";
import { countdown } from "./format";
import { RocketGlyph } from "./icons";
import "../hud.css";

const UpcomingPanel = dynamic(() => import("./HudPanels").then((m) => m.UpcomingPanel), { ssr: false });
const BellPanel = dynamic(() => import("./HudPanels").then((m) => m.BellPanel), { ssr: false });
const DistrictChip = dynamic(() => import("./DistrictChip"), { ssr: false });

type Panel = "launches" | "bell" | null;

/** Hud: "Upcoming launches" pill + panel, notification bell (signed in), hidden admin fireworks control. */
export default function LaunchHud() {
  const world = useWorld();
  useLaunchEvents(world);
  const [panel, setPanel] = useState<Panel>(null);
  const root = useRef<HTMLDivElement>(null);

  // Close on outside tap / Escape.
  useEffect(() => {
    if (!panel) return;
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setPanel(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPanel(null);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [panel]);

  return (
    <div ref={root} className="vtl-hud pointer-events-auto relative flex flex-col items-end gap-2 text-[#F4F1E9]" onPointerDown={(e) => e.stopPropagation()}>
      <div className="relative flex items-start justify-end gap-2">
        <UpcomingPill open={panel === "launches"} onToggle={() => setPanel((p) => (p === "launches" ? null : "launches"))} />
        {world.viewer && <Bell open={panel === "bell"} onToggle={() => setPanel((p) => (p === "bell" ? null : "bell"))} />}
        {panel === "launches" && <UpcomingPanel onClose={() => setPanel(null)} />}
        {panel === "bell" && world.viewer && <BellPanel onClose={() => setPanel(null)} />}
      </div>
      {!panel && <DistrictChip />}
      {world.viewer?.role === "admin" && <AdminHotkey />}
    </div>
  );
}

export function upcomingList(launches: LaunchDTO[], now: number): LaunchDTO[] {
  return launches
    .filter((l) => !l.cancelled && Date.parse(l.startsAt) + l.durationMinutes * 60_000 > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

function UpcomingPill({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { launches } = useWorldLaunches();
  const coarse = useNow(60_000);
  const list = upcomingList(launches, coarse);
  const next = list[0];
  const nextStart = next ? Date.parse(next.startsAt) : 0;
  const fine = useNow(next && nextStart - coarse < 11 * 60_000 ? 1000 : 60_000);
  const live = list.filter((l) => Date.parse(l.startsAt) <= fine);
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={`Upcoming launches: ${list.length}`}
      className="vtl-card vtl-gold flex h-11 min-w-11 items-center gap-2 px-3 text-left text-sm font-semibold transition-transform active:scale-95 sm:h-14 sm:px-4"
    >
      <span className={live.length ? "text-[#F2C06B]" : "text-[#72C6BD]"}>
        <RocketGlyph size={18} />
      </span>
      {live.length ? (
        <span className="flex items-center gap-1.5 text-[#F2C06B]">
          <span className="vtl-dot vtl-motion" /> {live.length} live
        </span>
      ) : next ? (
        <span className="flex flex-col leading-tight">
          <span className="hidden text-[11px] font-medium text-[#F4F1E9]/80 sm:block">Upcoming launch in</span>
          <span className="font-mono text-base tabular-nums sm:text-lg">{countdown(nextStart - fine)}</span>
        </span>
      ) : (
        <span className="hidden text-xs font-medium text-[#F4F1E9]/70 sm:inline">Launches</span>
      )}
      {list.length > 1 && <span className="rounded-full bg-[#566675] px-1.5 text-[11px] leading-5">{list.length}</span>}
    </button>
  );
}

function AdminHotkey() {
  const { launches } = useWorldLaunches();
  const world = useWorld();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.shiftKey && (e.key === "F" || e.key === "f"))) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const next = upcomingList(launches, Date.now())[0];
      const slug = next?.roomSlug ?? null;
      void api("/api/launches/preview", { method: "POST", json: { slug } }).catch(() => startPreview(slug));
      const room = slug ? world.roomBySlug(slug) : null;
      if (room) world.camera.focusCell(room.x, room.y, { animate: true });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [launches, world]);
  return null;
}

/* ------------------------------------------------------------------ bell */

function BellIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.6 1.8H4.4L6 16.5Z" />
      <path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
    </svg>
  );
}

function Bell({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const world = useWorld();
  const { inbox } = useInbox(world.viewer?.id ?? null, { defer: true });
  const unread = inbox?.unread ?? 0;
  const [ringKey, setRingKey] = useState(0);
  const prev = useRef(unread);
  useEffect(() => {
    if (unread > prev.current) setRingKey((k) => k + 1);
    prev.current = unread;
  }, [unread]);
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={unread ? `Notifications: ${unread} new` : "Notifications"}
      className="vtl-card relative grid h-11 w-11 place-items-center transition-transform active:scale-95 sm:h-14 sm:w-14"
    >
      <span key={ringKey} className={ringKey ? "vtl-bell-ring" : ""}>
        <BellIcon />
      </span>
      {unread > 0 && (
        <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-[#10151D] bg-[#F2C06B] px-1 text-[11px] font-bold text-[#10151D]">
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </button>
  );
}


