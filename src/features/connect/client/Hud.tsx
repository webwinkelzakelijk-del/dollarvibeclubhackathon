"use client";
import "./connect.css";
import { useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { useWorld } from "@/extensions/world-context";
import { LIMITS, teamEventText, type Ping } from "../shared";
import { closePanel, emitPing, getConnect, loadSummary, setClients, togglePanel, useConnect } from "./store";
import { InboxIcon, PeopleIcon } from "./icons";

/* Panels are their own chunks: downloaded only when opened. */
const InboxPanel = dynamic(() => import("./InboxPanel").then((m) => m.InboxPanel), { ssr: false });
const PeoplePanel = dynamic(() => import("./PeoplePanel").then((m) => m.PeoplePanel), { ssr: false });

const PRESENCE_WINDOW = 32_000;

/**
 * Hud (top-right): "People here now" + Inbox with unread badge.
 * Event-driven when closed: the only network work is one summary fetch, a signed-in heartbeat
 * (≤ every 40 s while the tab is visible) and refreshes triggered by private `connect.ping`s.
 */
export function ConnectHud() {
  const world = useWorld();
  const { summary, panel, clients } = useConnect();
  const viewerId = world.viewer?.id ?? null;
  const anchor = useRef<HTMLDivElement>(null);
  const seen = useRef(new Map<string, number>());
  const quality = world.quality ?? "high";

  // summary (badge + my private ping token) — after first paint
  useEffect(() => {
    if (!viewerId) return;
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) idle(() => void loadSummary(), { timeout: 2500 });
    else setTimeout(() => void loadSummary(), 800);
  }, [viewerId]);

  // world events -> private pings, team notifications, anonymous client count
  useEffect(
    () =>
      world.onWorldEvent((e) => {
        if (e.type === "presence.ping") {
          const id = String(e.payload.clientId ?? "");
          if (!id) return;
          const now = Date.now();
          seen.current.set(id, now);
          for (const [k, t] of seen.current) if (now - t > PRESENCE_WINDOW) seen.current.delete(k);
          setClients(seen.current.size);
          return;
        }
        const s = getConnect().summary;
        if (!s?.signedIn) return;
        if (e.type === "connect.ping") {
          const p = e.payload as unknown as Ping;
          if (p.to !== s.me.hash) return;
          emitPing(p);
          const open = getConnect().panel === "inbox";
          if (p.k === "typing" || p.k === "read") return;
          void loadSummary();
          if (open) return;
          if (p.k === "dm") world.toast("New direct message — open your inbox", { tone: "info" });
          else if (p.k === "req") world.toast("New connection request in your inbox", { tone: "info" });
          else if (p.k === "friend") world.toast("Your connections were updated", { tone: "success" });
          else if (p.k === "team") world.toast("Team update in your inbox", { tone: "info" });
          else if (p.k === "group") world.toast("Group update in your inbox", { tone: "info" });
          else if (p.k === "groupmsg") world.toast("New message in one of your groups", { tone: "info" });
          return;
        }
        // Teammates receive their rooms' notifications (persisted, fresh events only).
        if (e.id && e.roomId && s.teamRoomIds.includes(e.roomId) && Math.abs(Date.now() - Date.parse(e.createdAt)) < 20_000) {
          const text = teamEventText(e.type, e.payload);
          const room = world.rooms.find((r) => r.id === e.roomId);
          if (text && room) world.toast(`Team · ${room.profile.name}: ${text}`, { tone: "info" });
        }
      }),
    [world],
  );

  // signed-in heartbeat for "People here now" (skipped when the member hides their status)
  const hide = summary?.signedIn ? summary.hideOnline : false;
  const room = world.enteredSlug ?? null;
  useEffect(() => {
    if (!viewerId || hide) return;
    const beat = (leaving = false) => {
      const body = JSON.stringify({ room, leaving });
      if (leaving && navigator.sendBeacon) navigator.sendBeacon("/api/connect/presence", body);
      else void fetch("/api/connect/presence", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
    };
    if (document.visibilityState === "visible") beat();
    const t = window.setInterval(() => document.visibilityState === "visible" && beat(), LIMITS.heartbeatMs);
    const onVis = () => document.visibilityState === "visible" && beat();
    const onHide = () => beat(true);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onHide);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onHide);
    };
  }, [viewerId, hide, room]);

  // close on Escape
  useEffect(() => {
    if (!panel) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closePanel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel]);

  const total = summary?.signedIn ? summary.counts.total : 0;
  return (
    <div ref={anchor} className={`vtm-root vtm-hud vtm-q-${quality}`} onPointerDown={(e) => e.stopPropagation()}>
      <button
        type="button"
        className={`vtm-hud-btn${panel === "people" ? " is-on" : ""}`}
        onClick={() => togglePanel("people")}
        aria-expanded={panel === "people"}
        aria-label={`People here now: ${clients}`}
        title="People here now"
      >
        <PeopleIcon size={18} />
        <span className="vtm-hud-count">{clients}</span>
      </button>
      {viewerId ? (
        <button
          type="button"
          className={`vtm-hud-btn${panel === "inbox" ? " is-on" : ""}`}
          onClick={() => togglePanel("inbox")}
          aria-expanded={panel === "inbox"}
          aria-label={total ? `Inbox, ${total} unread` : "Inbox"}
          title="Inbox"
        >
          <InboxIcon size={19} />
          {total > 0 && (
            <span className="vtm-badge" key={total}>
              {total > 99 ? "99+" : total}
            </span>
          )}
        </button>
      ) : null}
      {panel === "inbox" && viewerId && <InboxPanel anchor={anchor} />}
      {panel === "people" && <PeoplePanel anchor={anchor} />}
    </div>
  );
}
