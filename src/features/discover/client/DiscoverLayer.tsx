"use client";
/**
 * F-3 DISCOVERY + RETURN LOOPS — the one component the holo host mounts (see ./host.ts for the props):
 *   dock (right edge): TOUR (with a "Start here" tag until the first tour) · TRIBE CHARTS · bell with unread badge
 *   #6  <Tour>          guided cinematic city tour
 *   #9  alert engine    SSE launch.reminder / launch.live / launch.update_posted / launch.scheduled / room.approved for
 *                       followed brands -> toast + bell inbox + optional OS notification + the brand's pin blinks;
 *                       a 30 s local launch-time check is the fallback; a 60 s heartbeat ticks the server scheduler
 *       <FollowMarkers> personal pins over followed buildings
 *   #10 <ChartsPanel>   weekly leaderboards
 * Also records an analytics "enter" hit when a room view opens (feeds the Most visited / Fastest growing boards).
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { WorldEvent } from "@/lib/events";
import type { LiveRoom } from "@/lib/rooms";
import { track } from "@/lib/track";
import { nowMs, refreshInbox, refreshWorld, useInbox, useWorldLaunches } from "@/features/launches/client/store";
import { launchPhase } from "@/features/launches/types";
import { holoToast } from "@/features/holo/ui/panels";
import { holoSound } from "@/features/holo/ui/sound";
import { LIVE_ALERT_WINDOW_MS, REMINDER_LEAD_MS, type AlertItem } from "../types";
import { alertsStore, osNotify, pushAlert } from "./alerts";
import { followStore } from "./follows";
import { WORLD_EVENT, type DiscoverHost } from "./host";
import { Tour, TOUR_SEEN_KEY } from "./Tour";
import { FollowMarkers } from "./FollowMarkers";
import { BellPanel } from "./Bell";
import { ChartsPanel } from "./Charts";
import "../discover.css";

type Panel = "charts" | "bell" | null;
const HEARTBEAT_MS = 60_000;
const CHECK_MS = 30_000;

export function DiscoverLayer({ host }: { host: DiscoverHost }) {
  const { rooms, viewer, active, roomView, profileOpen } = host;
  const bySlug = useMemo(() => new Map(rooms.map((r) => [r.slug, r])), [rooms]);
  const bySlugRef = useRef(bySlug);
  const hostRef = useRef(host);
  useEffect(() => {
    bySlugRef.current = bySlug;
    hostRef.current = host;
  });
  const [panel, setPanel] = useState<Panel>(null);
  const [tourNonce, setTourNonce] = useState(0);
  const [touring, setTouring] = useState(false);
  const [tourSeen, setTourSeen] = useState(true);

  /* ------------------------------------------------------------ follows (Lane G inbox store) */
  const inbox = useInbox(viewer?.id ?? null, { defer: true });
  useEffect(() => {
    if (!inbox.loaded) return;
    followStore.replace(inbox.signedIn ? (inbox.inbox?.following ?? []) : []);
    // server inbox (updates from followed rooms) -> the bell, silently; anything older than last-seen is read
    const lastSeen = inbox.inbox ? Date.parse(inbox.inbox.lastSeenAt) : 0;
    for (const u of inbox.inbox?.items ?? []) {
      const at = Date.parse(u.createdAt);
      pushAlert(
        { key: `update:${u.id}`, kind: u.kind === "launch" ? "launch" : "update", slug: u.roomSlug, name: u.roomName, title: `${u.roomName} posted an update`, body: u.title, at },
        { silent: true, read: at <= lastSeen },
      );
    }
  }, [inbox]);
  useEffect(() => {
    if (viewer === null) followStore.replace([]);
  }, [viewer]);
  const follows = useSyncExternalStore(followStore.subscribe, followStore.list, () => EMPTY);

  /* ------------------------------------------------------------ alerts */
  const alert = useCallback((a: Omit<AlertItem, "read" | "at">, tone: "gold" | "teal" | "glow", action: string) => {
    if (!pushAlert(a)) return;
    holoToast(
      {
        title: a.title,
        body: a.body,
        tone,
        action: { label: action, onClick: () => hostRef.current.enterRoom(a.slug) },
      },
      9000,
    );
    osNotify(a.title, a.body ?? "Vibe Tribe", a.key, () => hostRef.current.enterRoom(a.slug));
  }, []);

  // SSE world events (the host re-dispatches its single EventSource as window "vt:world")
  useEffect(() => {
    const on = (ev: Event) => {
      const e = (ev as CustomEvent<WorldEvent>).detail;
      if (!e || typeof e.type !== "string") return;
      const p = e.payload ?? {};
      // keep Lane G's launch list fresh (the holo host mounts no launch plugin on the map): countdowns, live pins, fallback
      if (e.type === "launch.scheduled" || e.type === "launch.updated" || e.type === "launch.cancelled") void refreshWorld();
      if (e.type === "launch.update_posted" && followStore.list().length) void refreshInbox();
      const slug = typeof p.slug === "string" ? p.slug : rooms0(bySlugRef.current, e.roomId)?.slug;
      if (!slug || !followStore.has(slug)) return;
      const name = bySlugRef.current.get(slug)?.profile.name ?? String(p.roomName ?? slug);
      const title = typeof p.title === "string" ? p.title : "";
      switch (e.type) {
        case "launch.reminder":
          alert({ key: `reminder:${p.launchId}`, kind: "reminder", slug, name, title: `${name} goes live in ${minsTo(p.startsAt)}`, body: title }, "gold", "Be there");
          break;
        case "launch.live":
          alert({ key: `live:${p.launchId}`, kind: "live", slug, name, title: `${name} opened their room (live now)`, body: title }, "teal", "Join live");
          break;
        case "launch.update_posted":
          alert({ key: `update:${p.updateId}`, kind: "update", slug, name, title: `${name} posted an update`, body: title }, "glow", "Visit");
          break;
        case "launch.scheduled":
          // starting within the reminder window: the reminder alert says it better (one toast, not two)
          if (typeof p.startsAt === "string" && Date.parse(p.startsAt) - nowMs() <= REMINDER_LEAD_MS) break;
          alert({ key: `launch:${p.launchId}`, kind: "launch", slug, name, title: `${name} announced a launch`, body: title }, "gold", "Visit");
          break;
        case "room.approved":
          // the host already toasts this for everyone: inbox + blink only
          pushAlert({ key: `refresh:${e.id || Date.now()}`, kind: "refresh", slug, name, title: `${name} refreshed their room` });
          break;
      }
    };
    window.addEventListener(WORLD_EVENT, on);
    return () => window.removeEventListener(WORLD_EVENT, on);
  }, [alert]);

  // launch times for followed rooms: live pins + the local fallback check (no map open = no server tick)
  const { launches } = useWorldLaunches();
  const [liveSlugs, setLiveSlugs] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    const check = () => {
      const now = nowMs();
      const live = new Set<string>();
      for (const l of launches) {
        const ph = launchPhase(l, now);
        if (ph === "live") live.add(l.roomSlug);
        if (!followStore.has(l.roomSlug)) continue;
        const s = Date.parse(l.startsAt);
        const name = bySlugRef.current.get(l.roomSlug)?.profile.name ?? l.roomName;
        if (ph === "upcoming" && s - now <= REMINDER_LEAD_MS)
          alert({ key: `reminder:${l.id}`, kind: "reminder", slug: l.roomSlug, name, title: `${name} goes live in ${Math.max(1, Math.round((s - now) / 60_000))} min`, body: l.title }, "gold", "Be there");
        else if (ph === "live" && now - s <= LIVE_ALERT_WINDOW_MS)
          alert({ key: `live:${l.id}`, kind: "live", slug: l.roomSlug, name, title: `${name} opened their room (live now)`, body: l.title }, "teal", "Join live");
      }
      setLiveSlugs((prev) => (prev.size === live.size && [...live].every((x) => prev.has(x)) ? prev : live));
    };
    check();
    const t = window.setInterval(check, CHECK_MS);
    return () => window.clearInterval(t);
  }, [launches, follows, alert]);

  // heartbeat: ticks the server's pre-launch scheduler while someone who follows brands has the map open
  useEffect(() => {
    if (!active || !follows.length) return;
    const beat = () => document.visibilityState === "visible" && void fetch("/api/discover/alerts", { cache: "no-store" }).catch(() => {});
    beat();
    const t = window.setInterval(beat, HEARTBEAT_MS);
    return () => window.clearInterval(t);
  }, [active, follows.length]);

  /* ------------------------------------------------------------ analytics: a room view = a visit */
  useEffect(() => {
    if (roomView) track("enter", roomView);
  }, [roomView]);

  /* ------------------------------------------------------------ tour start: host nonce, ?tour=1 */
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- persisted flag, read once on mount
      setTourSeen(!!localStorage.getItem(TOUR_SEEN_KEY));
    } catch {}
  }, []);
  const startTour = useCallback(() => {
    setPanel(null);
    setTouring(true);
    setTourSeen(true);
    setTourNonce((n) => n + 1);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the host asks for a tour (how-to "Start here")
    if (host.tourNonce && active) startTour();
  }, [host.tourNonce, active, startTour]);
  const autoTour = useRef(false);
  useEffect(() => {
    if (!active || autoTour.current) return;
    autoTour.current = true;
    try {
      const q = new URLSearchParams(window.location.search).get("tour");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- ?tour=1 deep link, once
      if (q === "1" || q === "full") startTour();
    } catch {}
  }, [active, startTour]);

  const unread = useSyncExternalStore(
    alertsStore.subscribe,
    () => alertsStore.get().items.filter((i) => !i.read).length,
    () => 0,
  );

  if (!host.map) return null;
  const dockHidden = !active || !!roomView || profileOpen || touring;

  return (
    <>
      <FollowMarkers host={host} liveSlugs={liveSlugs} />
      <nav className={`holo dsc-dock${dockHidden ? " is-hidden" : ""}`} aria-label="Discover" aria-hidden={dockHidden || undefined}>
        <button type="button" className="dsc-dock-btn holo-cut holo-cut-tl holo-hair" onClick={startTour} onPointerEnter={() => holoSound.play("hover")}>
          <TourIcon />
          <span className="holo-label holo-label-sm">Tour</span>
          {!tourSeen && <span className="dsc-start">Start here</span>}
        </button>
        <button
          type="button"
          className={`dsc-dock-btn holo-cut holo-hair${panel === "charts" ? " is-on" : ""}`}
          aria-expanded={panel === "charts"}
          onClick={() => setPanel((p) => (p === "charts" ? null : "charts"))}
          onPointerEnter={() => holoSound.play("hover")}
        >
          <ChartIcon />
          <span className="holo-label holo-label-sm">Charts</span>
        </button>
        <button
          type="button"
          className={`dsc-dock-btn holo-cut holo-cut-br holo-hair${panel === "bell" ? " is-on" : ""}`}
          aria-expanded={panel === "bell"}
          aria-label={unread ? `Alerts, ${unread} unread` : "Alerts"}
          onClick={() => setPanel((p) => (p === "bell" ? null : "bell"))}
          onPointerEnter={() => holoSound.play("hover")}
        >
          <BellIcon />
          <span className="holo-label holo-label-sm">Alerts</span>
          {unread > 0 && <span className="dsc-badge holo-num">{unread > 9 ? "9+" : unread}</span>}
        </button>
      </nav>
      {panel === "charts" && !dockHidden && <ChartsPanel host={host} onClose={() => setPanel(null)} />}
      {panel === "bell" && !dockHidden && <BellPanel host={host} bySlug={bySlug} onClose={() => setPanel(null)} />}
      <Tour host={host} nonce={tourNonce} onEnd={() => setTouring(false)} />
    </>
  );
}

const EMPTY: readonly string[] = [];
const minsTo = (iso: unknown) => {
  const t = typeof iso === "string" ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? `${Math.max(1, Math.round((t - nowMs()) / 60_000))} min` : "10 min";
};
function rooms0(by: Map<string, LiveRoom>, roomId: string | null): LiveRoom | undefined {
  if (!roomId) return undefined;
  for (const r of by.values()) if (r.id === roomId) return r;
  return undefined;
}

function TourIcon() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden>
      <path d="M3 15c3-1 4-6 7-6s3 4 7 2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2 2" />
      <circle cx="3" cy="15" r="1.8" fill="currentColor" />
      <path d="M15 4l2.6 2.6L15 9.2 12.4 6.6z" fill="none" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}
function ChartIcon() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden>
      <path d="M3 17h14" stroke="currentColor" strokeWidth="1.3" />
      <rect x="4" y="10" width="2.6" height="6" fill="currentColor" opacity="0.55" />
      <rect x="8.7" y="5" width="2.6" height="11" fill="currentColor" />
      <rect x="13.4" y="8" width="2.6" height="8" fill="currentColor" opacity="0.75" />
    </svg>
  );
}
function BellIcon() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden>
      <path d="M5 14V9a5 5 0 0110 0v5l1.5 1.5h-13z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M8.5 17.5h3" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}
